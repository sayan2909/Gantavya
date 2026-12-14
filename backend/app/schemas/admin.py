from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.common import FareBasis


class HeldFareItem(BaseModel):
    id: str
    leg_id: str
    from_name: str | None = None
    to_name: str | None = None
    mode: str | None = None
    amount: float
    fare_basis: FareBasis
    time_band: str | None = None
    traveled_at: str
    device_id: str | None = None
    created_at: str


class OpenReportItem(BaseModel):
    id: str
    kind: str
    target_type: str | None = None
    target_id: str | None = None
    note: str | None = None
    device_id: str | None = None
    status: str
    created_at: str


class AdminQueueResponse(BaseModel):
    held_fares: list[HeldFareItem] = Field(default_factory=list)
    open_reports: list[OpenReportItem] = Field(default_factory=list)


class ResolveReportRequest(BaseModel):
    status: Literal["resolved", "dismissed"] = "resolved"


class StopPatchRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1)
    name_bn: str | None = None
    aliases: list[str] | None = None
    type: str | None = None
    landmark_hint: str | None = None
    landmark_hint_bn: str | None = None
    photo_urls: list[str] | None = None
    status: Literal["pending", "verified", "rejected"] | None = None


class LegPatchRequest(BaseModel):
    operator: str | None = None
    vehicle_type: str | None = None
    fare_basis: FareBasis | None = None
    fare_type: Literal["fixed", "metered", "tariff_card", "negotiated", "app_estimate"] | None = (
        None
    )
    official_fare: float | None = Field(default=None, ge=0.0)
    seed_fare_low: float | None = Field(default=None, ge=0.0)
    seed_fare_high: float | None = Field(default=None, ge=0.0)
    typical_minutes: int | None = Field(default=None, ge=1)
    distance_km: float | None = Field(default=None, ge=0.0)
    reliability: float | None = Field(default=None, ge=0.0, le=1.0)
    notes: str | None = None
    status: Literal["pending", "verified", "rejected"] | None = None


class ImportRowErrorOut(BaseModel):
    row_number: int
    message: str


class AdminImportResponse(BaseModel):
    kind: str
    total_rows: int
    imported: int
    skipped_duplicates: int
    errors: list[ImportRowErrorOut] = Field(default_factory=list)


class AdminActionResponse(BaseModel):
    ok: bool = True
    id: str
    status: str | None = None
    extra: dict[str, Any] = Field(default_factory=dict)
