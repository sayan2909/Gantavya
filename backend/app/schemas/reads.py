from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import Confidence, FareBasis, LegFare, LegScheduleInfo, StopRef


class PlaceAutocompleteItem(BaseModel):
    kind: Literal["stop", "place"]
    id: str | None = None
    name: str
    name_bn: str | None = None
    lat: float
    lng: float
    type: str | None = None
    landmark_hint: str | None = None
    subtitle: str | None = None


class PlaceAutocompleteResponse(BaseModel):
    results: list[PlaceAutocompleteItem] = Field(default_factory=list)


class ReversePlaceResponse(BaseModel):
    name: str
    name_bn: str | None = None
    subtitle: str | None = None
    stop_id: str | None = None
    lat: float
    lng: float


class NearStopItem(BaseModel):
    id: str
    name: str
    name_bn: str | None = None
    type: str
    lat: float
    lng: float
    distance_m: float
    landmark_hint: str | None = None
    photo_urls: list[str] = Field(default_factory=list)
    zone: str
    region_code: str
    last_verified_at: str | None = None


class StopsNearResponse(BaseModel):
    stops: list[NearStopItem] = Field(default_factory=list)


class StopOutgoingLeg(BaseModel):
    id: str
    mode: str
    operator: str | None = None
    vehicle_type: str | None = None
    typical_minutes: int
    distance_km: float | None = None
    reliability: float
    to_stop: StopRef
    fare: LegFare | None = None
    schedule: LegScheduleInfo | None = None


class FareObservationItem(BaseModel):
    id: str
    leg_id: str
    amount: float
    fare_basis: FareBasis
    vehicle_type: str | None = None
    time_band: str | None = None
    traveled_at: str
    source: str


class StopDetailResponse(BaseModel):
    id: str
    name: str
    name_bn: str | None = None
    aliases: list[str] = Field(default_factory=list)
    type: str
    lat: float
    lng: float
    landmark_hint: str | None = None
    landmark_hint_bn: str | None = None
    photo_urls: list[str] = Field(default_factory=list)
    zone: str
    region_code: str
    last_verified_at: str | None = None
    outgoing_legs: list[StopOutgoingLeg] = Field(default_factory=list)
    recent_fares: list[FareObservationItem] = Field(default_factory=list)


class LegDetailResponse(BaseModel):
    id: str
    from_stop: StopRef
    to_stop: StopRef
    mode: str
    operator: str | None = None
    vehicle_type: str | None = None
    fare_basis: FareBasis
    fare_type: str
    typical_minutes: int
    distance_km: float | None = None
    reliability: float
    directions: list[str] = Field(default_factory=list)
    notes: str | None = None
    last_verified_at: str | None = None
    fare: LegFare | None = None
    schedule: LegScheduleInfo | None = None
    fare_history: list[FareObservationItem] = Field(default_factory=list)


class HubItem(BaseModel):
    id: str
    name: str
    name_bn: str | None = None
    type: str
    lat: float
    lng: float
    landmark_hint: str | None = None
    photo_urls: list[str] = Field(default_factory=list)
    zone: str
    outgoing_leg_count: int = 0


class HubsResponse(BaseModel):
    hubs: list[HubItem] = Field(default_factory=list)


class CoverageResponse(BaseModel):
    zone: str
    stops_count: int
    legs_count: int
    fare_observations_count: int
    route_pages_count: int
    confidence_mix: dict[Confidence, int]
