from datetime import UTC, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import FareBasis
from app.schemas.journeys import Journey

TimeBand = Literal["morning", "day", "evening", "night"]
ReportKind = Literal["wrong_info", "fare_change", "missing_stop", "other"]


class FareContextInput(BaseModel):
    waited_min: int | None = Field(default=None, ge=0, le=240)
    luggage: bool | None = None
    rain: bool | None = None
    festival: bool | None = None


class FareReportRequest(BaseModel):
    leg_id: UUID
    amount: float = Field(gt=0.0, le=20000.0)
    fare_basis: FareBasis
    time_band: TimeBand | None = None
    vehicle_type: str | None = Field(default=None, max_length=64)
    traveled_at: datetime | None = None
    context: FareContextInput | None = None
    hp: str = ""
    turnstile_token: str | None = None

    @field_validator("traveled_at")
    @classmethod
    def ensure_tz(cls, v: datetime | None) -> datetime | None:
        if v is None:
            return None
        return v if v.tzinfo is not None else v.replace(tzinfo=UTC)


class OkResponse(BaseModel):
    ok: bool = True
    id: str | None = None


class TripFeedbackRequest(BaseModel):
    search_id: str | None = Field(default=None, max_length=64)
    journey_snapshot: dict[str, Any]
    actual_minutes: int | None = Field(default=None, ge=1, le=1440)
    actual_cost: float | None = Field(default=None, ge=0.0, le=20000.0)
    delay_minutes: int | None = Field(default=None, ge=-60, le=600)
    rating: int | None = Field(default=None, ge=1, le=5)
    notes: str | None = Field(default=None, max_length=1000)
    hp: str = ""


class ReportRequest(BaseModel):
    kind: ReportKind
    target_type: str | None = Field(default=None, max_length=32)
    target_id: UUID | None = None
    note: str = Field(min_length=1, max_length=2000)
    hp: str = ""
    turnstile_token: str | None = None


class ShareJourneyRequest(BaseModel):
    journey_snapshot: dict[str, Any] | None = None
    search_id: str | None = None
    journey_id: str | None = None


class ShareJourneyResponse(BaseModel):
    code: str
    url: str


class SharedJourneyResponse(BaseModel):
    code: str
    journey_snapshot: dict[str, Any]
    created_at: str


class RoutePageSummary(BaseModel):
    slug: str
    from_stop: str
    to_stop: str
    from_name: str
    from_name_bn: str | None = None
    to_name: str
    to_name_bn: str | None = None
    title: str
    title_bn: str | None = None
    intro: str | None = None
    intro_bn: str | None = None


class RoutePagesResponse(BaseModel):
    route_pages: list[RoutePageSummary] = Field(default_factory=list)


class RoutePageDetailResponse(BaseModel):
    route_page: RoutePageSummary
    journeys: list[Journey] = Field(default_factory=list)
    notice: str | None = None
