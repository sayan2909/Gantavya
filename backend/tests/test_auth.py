from contextlib import nullcontext
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest

from app.core.config import Settings
from app.core.ratelimit import clear_rate_limits
from app.core.security import create_access_token, hmac_hash
from app.db.pool import db_session
from app.main import create_app
from app.routers import auth as auth_router
from app.services.fares import ObservationInput, compute_user_trust_score

JWT_SECRET = "test-jwt-secret-key-32-chars-minimum"


class _FakeResult:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self._rows = rows

    def fetchall(self) -> list[dict[str, Any]]:
        return self._rows

    def fetchone(self) -> dict[str, Any] | None:
        return self._rows[0] if self._rows else None


class _FakeAuthConn:
    def __init__(self) -> None:
        self.users: dict[str, dict[str, Any]] = {}
        self.email_otps: list[dict[str, Any]] = []
        self.refresh_tokens: list[dict[str, Any]] = []
        self.saved_trips: list[dict[str, Any]] = []
        self.stops: list[dict[str, Any]] = []
        self.legs: list[dict[str, Any]] = [
            {
                "id": "33333333-3333-3333-3333-333333333333",
                "fare_basis": "per_person",
                "fare_type": "negotiated",
                "official_fare": None,
                "seed_fare_low": 10.0,
                "seed_fare_high": 20.0,
                "current_median": 15.0,
                "status": "verified",
                "created_by": None,
            }
        ]
        self.fare_observations: list[dict[str, Any]] = []
        self.trip_feedback: list[dict[str, Any]] = []
        self.reports: list[dict[str, Any]] = []
        self.audit_log: list[dict[str, Any]] = []

    def transaction(self) -> nullcontext[None]:
        return nullcontext()

    def execute(self, sql: str, params: tuple[Any, ...] = ()) -> _FakeResult:
        normalized = " ".join(sql.split())

        if "UPDATE email_otps SET consumed_at = now() WHERE email = %s" in normalized:
            email = str(params[0])
            for row in self.email_otps:
                if row["email"] == email and row["consumed_at"] is None:
                    row["consumed_at"] = datetime.now(UTC)
            return _FakeResult([])

        if normalized.startswith("INSERT INTO email_otps"):
            otp_id = f"10000000-0000-0000-0000-{len(self.email_otps) + 1:012d}"
            self.email_otps.append(
                {
                    "id": otp_id,
                    "email": str(params[0]),
                    "code_hash": str(params[1]),
                    "expires_at": params[2],
                    "attempts": 0,
                    "consumed_at": None,
                    "ip": params[3],
                    "created_at": datetime.now(UTC),
                }
            )
            return _FakeResult([])

        if "FROM email_otps WHERE email = %s" in normalized:
            email = str(params[0])
            now = datetime.now(UTC)
            matches = [
                r
                for r in reversed(self.email_otps)
                if r["email"] == email and r["consumed_at"] is None and r["expires_at"] > now
            ]
            return _FakeResult(matches[:1])

        if normalized.startswith("UPDATE email_otps SET attempts = %s"):
            attempts, _, max_attempts, oid = params
            for r in self.email_otps:
                if r["id"] == str(oid):
                    r["attempts"] = int(attempts)
                    if int(attempts) >= int(max_attempts):
                        r["consumed_at"] = datetime.now(UTC)
            return _FakeResult([])

        if normalized.startswith("UPDATE email_otps SET consumed_at = now() WHERE id ="):
            oid = str(params[0])
            for r in self.email_otps:
                if r["id"] == oid:
                    r["consumed_at"] = datetime.now(UTC)
            return _FakeResult([])

        if "FROM users WHERE email = %s" in normalized:
            email = str(params[0])
            user = next((u for u in self.users.values() if u["email"] == email), None)
            return _FakeResult([user] if user else [])

        if "FROM users WHERE id = %s::uuid" in normalized:
            uid = str(params[0])
            user = self.users.get(uid)
            return _FakeResult([user] if user else [])

        if "SELECT id::text AS id, email, banned FROM users WHERE id = %s" in normalized:
            user = self.users.get(str(params[0]))
            return _FakeResult([user] if user else [])

        if normalized.startswith("UPDATE users SET google_sub = %s"):
            gsub, uid = str(params[0]), str(params[1])
            if uid in self.users:
                self.users[uid]["google_sub"] = gsub
            return _FakeResult([])

        if normalized.startswith("UPDATE users SET consent_at = %s"):
            ts, uid = params[0], str(params[1])
            if uid in self.users:
                self.users[uid]["consent_at"] = ts
            return _FakeResult([])

        if normalized.startswith("UPDATE users SET banned = true"):
            uid = str(params[0])
            if uid in self.users:
                self.users[uid]["banned"] = True
            return _FakeResult([])

        if normalized.startswith("UPDATE users SET display_name = %s"):
            disp, lang, uid = params[0], params[1], str(params[2])
            if uid in self.users:
                self.users[uid]["display_name"] = disp
                self.users[uid]["language"] = lang
                return _FakeResult([self.users[uid]])
            return _FakeResult([])

        if normalized.startswith("INSERT INTO users"):
            uid = f"20000000-0000-0000-0000-{len(self.users) + 1:012d}"
            user = {
                "id": uid,
                "google_sub": params[0],
                "email": str(params[1]),
                "display_name": None,
                "language": "en",
                "role": str(params[2]),
                "trust_score": 1.0,
                "banned": False,
                "consent_at": params[3],
            }
            self.users[uid] = user
            return _FakeResult([user])

        if normalized.startswith("INSERT INTO refresh_tokens"):
            tid = f"30000000-0000-0000-0000-{len(self.refresh_tokens) + 1:012d}"
            self.refresh_tokens.append(
                {
                    "id": tid,
                    "user_id": str(params[0]),
                    "token_hash": str(params[1]),
                    "expires_at": params[2],
                    "revoked_at": None,
                }
            )
            return _FakeResult([])

        if "FROM refresh_tokens rt JOIN users u" in normalized:
            thash = str(params[0])
            now = datetime.now(UTC)
            rt = next(
                (
                    r
                    for r in self.refresh_tokens
                    if (
                        r["token_hash"] == thash
                        and r["revoked_at"] is None
                        and r["expires_at"] > now
                    )
                ),
                None,
            )
            if rt is None:
                return _FakeResult([])
            user = self.users.get(rt["user_id"])
            if not user:
                return _FakeResult([])
            return _FakeResult([{**user, "token_id": rt["id"]}])

        if normalized.startswith("UPDATE refresh_tokens SET revoked_at = now() WHERE id ="):
            tid = str(params[0])
            for r in self.refresh_tokens:
                if r["id"] == tid:
                    r["revoked_at"] = datetime.now(UTC)
            return _FakeResult([])

        if normalized.startswith("UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash ="):
            thash = str(params[0])
            for r in self.refresh_tokens:
                if r["token_hash"] == thash:
                    r["revoked_at"] = datetime.now(UTC)
            return _FakeResult([])

        if normalized.startswith("INSERT INTO saved_trips"):
            uid, _, shash = str(params[0]), params[1], str(params[2])
            existing = next(
                (
                    t
                    for t in self.saved_trips
                    if t["user_id"] == uid and t["snapshot_hash"] == shash
                ),
                None,
            )
            if existing is None:
                existing = {
                    "id": f"40000000-0000-0000-0000-{len(self.saved_trips) + 1:012d}",
                    "user_id": uid,
                    "journey": {"id": "j-1"},
                    "snapshot_hash": shash,
                    "created_at": datetime.now(UTC),
                }
                self.saved_trips.append(existing)
            return _FakeResult([existing])

        if normalized.startswith("SELECT") and "FROM saved_trips" in normalized:
            uid = str(params[0])
            return _FakeResult([t for t in self.saved_trips if t["user_id"] == uid])

        if "DELETE FROM saved_trips WHERE user_id = %s::uuid" in normalized:
            uid = str(params[0])
            self.saved_trips = [t for t in self.saved_trips if t["user_id"] != uid]
            return _FakeResult([])

        if normalized.startswith("UPDATE fare_observations SET user_id = NULL"):
            uid = str(params[0])
            for obs in self.fare_observations:
                if obs.get("user_id") == uid:
                    obs["user_id"] = None
            return _FakeResult([])

        if normalized.startswith("UPDATE stops SET created_by = NULL"):
            uid = str(params[0])
            for st in self.stops:
                if st.get("created_by") == uid:
                    st["created_by"] = None
            return _FakeResult([])

        if normalized.startswith("UPDATE legs SET created_by = NULL"):
            uid = str(params[0])
            for lg in self.legs:
                if lg.get("created_by") == uid:
                    lg["created_by"] = None
            return _FakeResult([])

        if normalized.startswith("DELETE FROM users WHERE id = %s::uuid"):
            self.users.pop(str(params[0]), None)
            return _FakeResult([])

        if "FROM legs l LEFT JOIN leg_fares lf ON lf.leg_id = l.id WHERE l.id = %s" in normalized:
            lid = str(params[0])
            leg = next((lg for lg in self.legs if lg["id"] == lid), None)
            return _FakeResult([leg] if leg else [])

        if "FROM fare_observations WHERE leg_id = %s AND device_id = %s" in normalized:
            return _FakeResult([])

        if normalized.startswith("INSERT INTO fare_observations"):
            self.fare_observations.append(
                {
                    "id": f"50000000-0000-0000-0000-{len(self.fare_observations) + 1:012d}",
                    "leg_id": str(params[0]),
                    "amount": float(params[1]),
                    "weight": float(params[7]),
                    "status": str(params[8]),
                    "user_id": str(params[10]) if params[10] else None,
                }
            )
            return _FakeResult([])

        if normalized.startswith("INSERT INTO stops"):
            sid = f"60000000-0000-0000-0000-{len(self.stops) + 1:012d}"
            self.stops.append(
                {
                    "id": sid,
                    "name": params[0],
                    "status": "pending",
                    "created_by": str(params[-1]),
                }
            )
            return _FakeResult([{"id": sid}])

        if normalized.startswith("INSERT INTO audit_log"):
            self.audit_log.append({"actor": params[0], "action": params[1]})
            return _FakeResult([])

        return _FakeResult([])


@pytest.fixture()
def auth_app():  # type: ignore[no-untyped-def]
    clear_rate_limits()
    app = create_app(
        Settings(
            jwt_secret=JWT_SECRET,
            admin_emails="boss@gantavya.in",
            google_client_id="google-client-123",
            app_env="local",
        )
    )
    conn = _FakeAuthConn()
    app.dependency_overrides[db_session] = lambda: conn
    yield app, conn
    app.dependency_overrides.clear()


@pytest.mark.anyio
async def test_expired_and_invalid_tokens_return_401(auth_app) -> None:  # type: ignore[no-untyped-def]
    app, _ = auth_app
    expired = create_access_token(
        user_id="20000000-0000-0000-0000-000000000001",
        role="user",
        secret=JWT_SECRET,
        now=datetime.now(UTC) - timedelta(minutes=30),
    )
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        r_invalid = await client.get(
            "/api/v1/me",
            headers={"Authorization": "Bearer not-a-jwt"},
        )
        r_expired = await client.get(
            "/api/v1/me",
            headers={"Authorization": f"Bearer {expired}"},
        )

    assert r_invalid.status_code == 401
    assert r_expired.status_code == 401


@pytest.mark.anyio
async def test_otp_flow_once_expiry_lockout_and_admin_email(
    auth_app,  # type: ignore[no-untyped-def]
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app, conn = auth_app
    captured_codes: list[str] = []

    def fake_send(**kwargs: Any) -> None:
        captured_codes.append(str(kwargs["code"]))

    monkeypatch.setattr(auth_router, "_send_otp_email", fake_send)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        # Request OTP for unknown vs known email always answers ok
        r1 = await client.post(
            "/api/v1/auth/email/request",
            json={"email": "Boss@Gantavya.in", "consent": True},
        )
        assert r1.status_code == 200
        assert r1.json()["ok"] is True
        code1 = captured_codes[-1]

        # Verify succeeds once, creates user with role admin & consent_at
        v1 = await client.post(
            "/api/v1/auth/email/verify",
            json={"email": "boss@gantavya.in", "code": code1, "consent": True},
        )
        assert v1.status_code == 200
        tokens = v1.json()
        assert tokens["user"]["role"] == "admin"
        assert tokens["user"]["consent_at"] is not None

        # Same OTP cannot be reused
        reuse = await client.post(
            "/api/v1/auth/email/verify",
            json={"email": "boss@gantavya.in", "code": code1},
        )
        assert reuse.status_code == 401

        # 5 wrong attempts lock the OTP
        await client.post("/api/v1/auth/email/request", json={"email": "user@gantavya.in"})
        code2 = captured_codes[-1]
        wrong_code = "000000" if code2 != "000000" else "999999"
        for _ in range(5):
            bad = await client.post(
                "/api/v1/auth/email/verify",
                json={"email": "user@gantavya.in", "code": wrong_code},
            )
            assert bad.status_code == 401
        locked = await client.post(
            "/api/v1/auth/email/verify",
            json={"email": "user@gantavya.in", "code": code2},
        )
        assert locked.status_code == 401

        # Expired OTP fails
        await client.post("/api/v1/auth/email/request", json={"email": "exp@gantavya.in"})
        exp_code = captured_codes[-1]
        conn.email_otps[-1]["expires_at"] = datetime.now(UTC) - timedelta(minutes=1)
        exp_resp = await client.post(
            "/api/v1/auth/email/verify",
            json={"email": "exp@gantavya.in", "code": exp_code},
        )
        assert exp_resp.status_code == 401


@pytest.mark.anyio
async def test_google_refresh_logout_roles_ban_and_delete_me(
    auth_app,  # type: ignore[no-untyped-def]
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app, conn = auth_app

    def fake_verify_google(token: str, client_id: str) -> dict[str, Any]:
        return {"email": "commuter@example.com", "sub": "google-sub-1"}

    monkeypatch.setattr(auth_router, "verify_google_id_token", fake_verify_google)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        g_resp = await client.post(
            "/api/v1/auth/google",
            json={"id_token": "valid-google-token", "consent": True},
        )
        assert g_resp.status_code == 200
        g_data = g_resp.json()
        access = g_data["access_token"]
        refresh = g_data["refresh_token"]
        uid = g_data["user"]["id"]

        # Normal user gets 403 on admin endpoints
        admin_denied = await client.get(
            "/api/v1/admin/queue",
            headers={"Authorization": f"Bearer {access}"},
        )
        assert admin_denied.status_code == 403

        # Signed-in fare report stores user_id and weight = clamp(0.6 * 1.0, 0.3, 1.2) = 0.6
        fare_resp = await client.post(
            "/api/v1/fares",
            headers={"Authorization": f"Bearer {access}", "X-Device-Id": "dev-auth"},
            json={
                "leg_id": "33333333-3333-3333-3333-333333333333",
                "amount": 16,
                "fare_basis": "per_person",
            },
        )
        assert fare_resp.status_code == 200
        assert conn.fare_observations[0]["user_id"] == uid
        assert conn.fare_observations[0]["weight"] == pytest.approx(0.6)

        # Save trip & suggest pending stop
        saved = await client.post(
            "/api/v1/me/trips",
            headers={"Authorization": f"Bearer {access}"},
            json={"journey": {"id": "j-1"}, "snapshot_hash": "hash-abc-123"},
        )
        assert saved.status_code == 200
        assert len(conn.saved_trips) == 1

        stop_sug = await client.post(
            "/api/v1/stops",
            headers={"Authorization": f"Bearer {access}"},
            json={"name": "College Street", "type": "crossing", "lat": 22.575, "lng": 88.363},
        )
        assert stop_sug.status_code == 200
        assert conn.stops[0]["status"] == "pending"

        # Refresh rotates token (old one cannot be reused)
        ref = await client.post("/api/v1/auth/refresh", json={"refresh_token": refresh})
        assert ref.status_code == 200
        new_refresh = ref.json()["refresh_token"]
        assert new_refresh != refresh
        old_reuse = await client.post("/api/v1/auth/refresh", json={"refresh_token": refresh})
        assert old_reuse.status_code == 401

        # Logout revokes refresh token
        out = await client.post("/api/v1/auth/logout", json={"refresh_token": new_refresh})
        assert out.status_code == 200
        after_logout = await client.post(
            "/api/v1/auth/refresh",
            json={"refresh_token": new_refresh},
        )
        assert after_logout.status_code == 401

        # DELETE /me removes saved trips and nulls user_id / created_by on contributions
        del_resp = await client.delete(
            "/api/v1/me",
            headers={"Authorization": f"Bearer {access}"},
        )
        assert del_resp.status_code == 200
        assert conn.saved_trips == []
        assert conn.fare_observations[0]["user_id"] is None
        assert conn.stops[0]["created_by"] is None

        # Banned user gets 403 on writes
        banned_id = "20000000-0000-0000-0000-000000000099"
        conn.users[banned_id] = {
            "id": banned_id,
            "email": "banned@example.com",
            "role": "user",
            "trust_score": 1.0,
            "banned": True,
            "language": "en",
        }
        banned_token = create_access_token(user_id=banned_id, role="user", secret=JWT_SECRET)
        banned_write = await client.post(
            "/api/v1/fares",
            headers={"Authorization": f"Bearer {banned_token}", "X-Device-Id": "dev-b"},
            json={
                "leg_id": "33333333-3333-3333-3333-333333333333",
                "amount": 16,
                "fare_basis": "per_person",
            },
        )
        assert banned_write.status_code == 403
        assert hmac_hash(JWT_SECRET, "check") != ""


def test_trust_score_rises_and_falls_and_held_never_lowers() -> None:
    now = datetime.now(UTC)
    leg_medians = {"leg-1": 20.0}
    observations = [
        ObservationInput(
            id="o1",
            leg_id="leg-1",
            amount=21.0,  # within 15% of 20 -> +0.05
            fare_basis="per_person",
            traveled_at=now,
            source="community",
            status="accepted",
        ),
        ObservationInput(
            id="o2",
            leg_id="leg-1",
            amount=35.0,  # mod accepted -> +0.05
            fare_basis="per_person",
            traveled_at=now,
            source="community",
            status="accepted",
        ),
        ObservationInput(
            id="o3",
            leg_id="leg-1",
            amount=99.0,  # held alone -> 0 change
            fare_basis="per_person",
            traveled_at=now,
            source="community",
            status="held",
        ),
        ObservationInput(
            id="o4",
            leg_id="leg-1",
            amount=500.0,  # rejected -> -0.20
            fare_basis="per_person",
            traveled_at=now,
            source="community",
            status="rejected",
        ),
    ]
    score = compute_user_trust_score(observations, leg_medians, mod_accepted_ids={"o2"})
    assert score == 0.9

    # Capped at 2.0
    many_good = [
        ObservationInput(
            id=f"g{i}",
            leg_id="leg-1",
            amount=20.0,
            fare_basis="per_person",
            traveled_at=now,
            source="community",
            status="accepted",
        )
        for i in range(30)
    ]
    assert compute_user_trust_score(many_good, leg_medians, set()) == 2.0


def test_send_otp_email_uses_nodemailer_when_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    sent_requests: list[dict[str, Any]] = []

    class _FakeResp:
        status_code = 200
        headers = {"content-type": "application/json"}

        def json(self) -> dict[str, Any]:
            return {"ok": True}

    class _FakeClient:
        def __init__(self, timeout: float = 10.0) -> None:
            self.timeout = timeout

        def __enter__(self) -> "_FakeClient":
            return self

        def __exit__(self, *args: object) -> None:
            return None

        def post(self, url: str, headers: dict[str, str], json: dict[str, Any]) -> _FakeResp:
            sent_requests.append({"url": url, "headers": headers, "json": json})
            return _FakeResp()

    monkeypatch.setattr(auth_router.httpx, "Client", _FakeClient)

    auth_router._send_otp_email(
        to_email="commuter@example.com",
        code="123456",
        app_env="local",
        email_api_key="",
        email_from="",
        nodemailer_url="http://127.0.0.1:3000/api/internal/send-otp",
        mailer_secret="secret-123",
    )

    assert len(sent_requests) == 1
    assert sent_requests[0]["url"] == "http://127.0.0.1:3000/api/internal/send-otp"
    assert sent_requests[0]["headers"]["X-Mailer-Secret"] == "secret-123"
    assert sent_requests[0]["json"]["to"] == "commuter@example.com"
    assert sent_requests[0]["json"]["code"] == "123456"
