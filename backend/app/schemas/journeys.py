from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import Confidence, Lang, LegFare, StopRef


class CoordPoint(BaseModel):
    lat: float = Field(ge=-90.0, le=90.0)
    lng: float = Field(ge=-180.0, le=180.0)


class StopPoint(BaseModel):
    stop_id: str = Field(min_length=1)


EndpointInput = CoordPoint | StopPoint
Preference = Literal["cheapest", "fastest", "comfortable"]


class SearchRequest(BaseModel):
    origin: EndpointInput
    destination: EndpointInput
    depart_at: str | None = None
    preference: Preference = "cheapest"
    group_size: Literal[1, 2, 3, 4] = 1
    max_transfers: int = Field(default=3, ge=0, le=6)
    avoid_modes: list[str] = Field(default_factory=list)
    lang: Lang = "en"


class JourneyLeg(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    leg_id: str | None = None
    mode: str
    from_stop: StopRef = Field(alias="from", serialization_alias="from")
    to_stop: StopRef = Field(alias="to", serialization_alias="to")
    minutes: int
    wait_minutes: int
    fare: LegFare | None = None
    schedule_note: str | None = None
    directions: list[str] = Field(default_factory=list)
    photo_url: str | None = None


class JourneyFare(BaseModel):
    ticket_total: float | None = None
    true_cost: float | None = None
    low: float | None = None
    high: float | None = None
    confidence: Confidence


class BookingLink(BaseModel):
    kind: str
    label: str
    url: str


class Journey(BaseModel):
    id: str
    label: Literal["Cheapest", "Fastest", "Best overall"] | None = None
    tier: Literal[1, 2, 3]
    total_minutes: int
    wait_minutes: int
    transfers: int
    fare: JourneyFare
    reliability: float
    legs: list[JourneyLeg]
    booking_links: list[BookingLink] = Field(default_factory=list)
    notice: str | None = None


class SearchResponse(BaseModel):
    search_id: str
    journeys: list[Journey]
    notice: str | None = None
