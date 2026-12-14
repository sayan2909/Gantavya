from cachetools import TTLCache
from fastapi import HTTPException, Request

SEARCH_LIMIT_PER_DEVICE_MIN = 60
SEARCH_LIMIT_PER_IP_MIN = 300
WRITE_LIMIT_PER_DEVICE_HOUR = 10
WRITE_LIMIT_PER_IP_HOUR = 60
WRITE_LIMIT_PER_USER_HOUR = 20
OTP_LIMIT_PER_EMAIL_HOUR = 3
OTP_LIMIT_PER_IP_HOUR = 5

_minute_counters: TTLCache[str, int] = TTLCache(maxsize=50000, ttl=60)
_hour_counters: TTLCache[str, int] = TTLCache(maxsize=50000, ttl=3600)


def clear_rate_limits() -> None:
    """Reset in-memory rate limit counters (for tests)."""
    _minute_counters.clear()
    _hour_counters.clear()


def _increment(cache: TTLCache[str, int], key: str, limit: int) -> None:
    count = int(cache.get(key, 0)) + 1
    if count > limit:
        raise HTTPException(
            status_code=429,
            detail={"code": "rate_limited", "message": "Too many requests, please try again later"},
        )
    cache[key] = count


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
    if forwarded:
        return forwarded
    return request.client.host if request.client else "unknown"


def check_search_limits(request: Request, device_id: str | None) -> None:
    ip = get_client_ip(request)
    _increment(_minute_counters, f"search:ip:{ip}", SEARCH_LIMIT_PER_IP_MIN)
    if device_id:
        _increment(_minute_counters, f"search:dev:{device_id}", SEARCH_LIMIT_PER_DEVICE_MIN)


def check_write_limits(
    request: Request,
    device_id: str | None,
    user_id: str | None = None,
) -> None:
    ip = get_client_ip(request)
    _increment(_hour_counters, f"write:ip:{ip}", WRITE_LIMIT_PER_IP_HOUR)
    if device_id:
        _increment(_hour_counters, f"write:dev:{device_id}", WRITE_LIMIT_PER_DEVICE_HOUR)
    if user_id:
        _increment(_hour_counters, f"write:user:{user_id}", WRITE_LIMIT_PER_USER_HOUR)


def check_otp_request_limits(request: Request, email: str) -> None:
    ip = get_client_ip(request)
    _increment(_hour_counters, f"otp:ip:{ip}", OTP_LIMIT_PER_IP_HOUR)
    _increment(_hour_counters, f"otp:email:{email.lower()}", OTP_LIMIT_PER_EMAIL_HOUR)
