from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import FareBasis, Lang


class EmailOtpRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    consent: bool = False
    turnstile_token: str | None = None

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@", 1)[1]:
            raise ValueError("Invalid email address")
        return cleaned


class EmailOtpVerifyRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")
    consent: bool = False

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()


class GoogleAuthRequest(BaseModel):
    id_token: str = Field(min_length=10)
    consent: bool = False


class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(min_length=10)


class UserProfile(BaseModel):
    id: str
    email: str
    display_name: str | None = None
    language: Lang = "en"
    role: Literal["user", "moderator", "admin"] = "user"
    trust_score: float = 1.0
    banned: bool = False
    consent_at: str | None = None


class AuthTokensResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int = 900
    user: UserProfile


class MePatchRequest(BaseModel):
    display_name: str | None = Field(default=None, max_length=100)
    language: Lang | None = None


class SaveTripRequest(BaseModel):
    journey: dict[str, Any]
    snapshot_hash: str = Field(min_length=4, max_length=128)


class SavedTripItem(BaseModel):
    id: str
    journey: dict[str, Any]
    snapshot_hash: str
    created_at: str


class SavedTripsResponse(BaseModel):
    trips: list[SavedTripItem] = Field(default_factory=list)


class SuggestStopRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    name_bn: str | None = Field(default=None, max_length=120)
    aliases: list[str] = Field(default_factory=list)
    type: str = Field(min_length=2, max_length=40)
    lat: float = Field(ge=-90.0, le=90.0)
    lng: float = Field(ge=-180.0, le=180.0)
    landmark_hint: str | None = Field(default=None, max_length=240)
    landmark_hint_bn: str | None = Field(default=None, max_length=240)
    zone: str = "kolkata"
    region_code: str = "WB"
    turnstile_token: str | None = None


class SuggestLegRequest(BaseModel):
    from_stop: UUID
    to_stop: UUID
    mode: str = Field(min_length=2, max_length=32)
    operator: str | None = Field(default=None, max_length=120)
    vehicle_type: str | None = Field(default=None, max_length=64)
    fare_basis: FareBasis = "per_person"
    fare_type: Literal["fixed", "metered", "tariff_card", "negotiated", "app_estimate"] = (
        "negotiated"
    )
    seed_fare_low: float | None = Field(default=None, ge=0.0, le=20000.0)
    seed_fare_high: float | None = Field(default=None, ge=0.0, le=20000.0)
    typical_minutes: int = Field(ge=1, le=1440)
    notes: str | None = Field(default=None, max_length=500)
    turnstile_token: str | None = None
