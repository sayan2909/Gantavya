from typing import Literal

from pydantic import BaseModel, Field

Confidence = Literal["official", "unverified", "early", "good", "strong"]
FareBasis = Literal["per_person", "per_vehicle"]
Lang = Literal["en", "bn"]


class StopRef(BaseModel):
    id: str | None = None
    name: str
    name_bn: str | None = None
    lat: float
    lng: float
    landmark_hint: str | None = None


class LegFare(BaseModel):
    median: float | None = None
    low: float | None = None
    high: float | None = None
    basis: FareBasis
    type: str
    confidence: Confidence
    n_reports: int = 0
    possible_change: bool = False
    last_verified_at: str | None = None


class LegScheduleInfo(BaseModel):
    schedule_type: str
    params: dict[str, object] = Field(default_factory=dict)
