from app.schemas.journeys import BookingLink

LONG_DISTANCE_KM = 60.0
SCHEDULED_MODES = frozenset({"metro", "local_train", "train", "tram", "flight"})


def uber_deep_link(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
) -> str:
    """Return Uber pickup/dropoff web deep link URL."""
    return (
        "https://m.uber.com/ul/?action=setPickup"
        f"&pickup[latitude]={origin_lat:.6f}&pickup[longitude]={origin_lng:.6f}"
        f"&dropoff[latitude]={dest_lat:.6f}&dropoff[longitude]={dest_lng:.6f}"
    )


def google_maps_transit_link(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
) -> str:
    """Return Google Maps transit directions URL."""
    return (
        "https://www.google.com/maps/dir/?api=1"
        f"&origin={origin_lat:.6f},{origin_lng:.6f}"
        f"&destination={dest_lat:.6f},{dest_lng:.6f}"
        "&travelmode=transit"
    )


def ola_website_link() -> str:
    return "https://www.olacabs.com/"


def rapido_website_link() -> str:
    return "https://www.rapido.bike/"


def irctc_website_link() -> str:
    return "https://www.irctc.co.in/"


def redbus_website_link() -> str:
    return "https://www.redbus.in/"


def build_booking_links(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    *,
    modes: list[str] | None = None,
    distance_km: float = 0.0,
) -> list[BookingLink]:
    """Build verified booking and transit deep links for a journey."""
    links: list[BookingLink] = [
        BookingLink(
            kind="uber",
            label="Uber",
            url=uber_deep_link(origin_lat, origin_lng, dest_lat, dest_lng),
        ),
        BookingLink(
            kind="ola",
            label="Ola",
            url=ola_website_link(),
        ),
        BookingLink(
            kind="rapido",
            label="Rapido",
            url=rapido_website_link(),
        ),
    ]

    if modes and any(m in SCHEDULED_MODES for m in modes):
        links.append(
            BookingLink(
                kind="google_maps",
                label="Open in Google Maps",
                url=google_maps_transit_link(origin_lat, origin_lng, dest_lat, dest_lng),
            )
        )

    if distance_km >= LONG_DISTANCE_KM:
        links.append(BookingLink(kind="irctc", label="IRCTC", url=irctc_website_link()))
        links.append(BookingLink(kind="redbus", label="redBus", url=redbus_website_link()))

    return links
