from app.schemas.journeys import CoordPoint, SearchRequest, StopPoint
from app.services.routing import (
    TransportGraph,
    build_graph_from_data,
    find_journeys,
)


def make_fixture_graph() -> TransportGraph:
    """Create a small in-memory graph covering parallel legs, transfer, and per_vehicle."""
    stops = [
        {
            "id": "stop-a",
            "name": "Sealdah",
            "name_bn": "শিয়ালদহ",
            "lat": 22.5697,
            "lng": 88.3704,
            "landmark_hint": "Main gate",
            "landmark_hint_bn": "প্রধান গেট",
            "photo_urls": ["https://example.com/sealdah.jpg"],
            "region_code": "WB",
        },
        {
            "id": "stop-b",
            "name": "Esplanade",
            "name_bn": "এসপ্ল্যানেড",
            "lat": 22.5649,
            "lng": 88.3518,
            "landmark_hint": "Metro gate 2",
            "landmark_hint_bn": "মেট্রো গেট ২",
            "photo_urls": [],
            "region_code": "WB",
        },
        {
            "id": "stop-c",
            "name": "Esplanade Bus Stand",
            "name_bn": "এসপ্ল্যানেড বাস স্ট্যান্ড",
            "lat": 22.5655,
            "lng": 88.3524,
            "landmark_hint": "Near tram depot",
            "landmark_hint_bn": "ট্রাম ডিপোর কাছে",
            "photo_urls": [],
            "region_code": "WB",
        },
        {
            "id": "stop-d",
            "name": "Howrah",
            "name_bn": "হাওড়া",
            "lat": 22.5839,
            "lng": 88.3426,
            "landmark_hint": "Old complex",
            "landmark_hint_bn": "পুরনো কমপ্লেক্স",
            "photo_urls": [],
            "region_code": "WB",
        },
    ]

    legs = [
        # Parallel toto (cheap, slow) and auto (per_vehicle, faster) from A -> B
        {
            "id": "leg-toto-ab",
            "from_stop": "stop-a",
            "to_stop": "stop-b",
            "mode": "toto",
            "fare_basis": "per_person",
            "fare_type": "negotiated",
            "official_fare": None,
            "seed_fare_low": 8,
            "seed_fare_high": 12,
            "typical_minutes": 7,
            "reliability": 0.85,
            "directions": [{"en": "Board toto outside gate", "bn": "গেটের বাইরে টোটো ধরুন"}],
            "lf_median": 8.0,
            "lf_low": 8.0,
            "lf_high": 12.0,
            "lf_n_reports": 4,
            "lf_confidence": "good",
            "lf_possible_change": False,
            "lf_median_wait_min": 2.0,
            "ls_schedule_type": "fills_up",
            "ls_params": {},
        },
        {
            "id": "leg-auto-ab",
            "from_stop": "stop-a",
            "to_stop": "stop-b",
            "mode": "auto",
            "fare_basis": "per_vehicle",
            "fare_type": "negotiated",
            "official_fare": None,
            "seed_fare_low": 90,
            "seed_fare_high": 120,
            "typical_minutes": 14,
            "reliability": 0.65,
            "directions": [{"en": "Reserve auto", "bn": "অটো রিজার্ভ করুন"}],
            "lf_median": 90.0,
            "lf_low": 75.0,
            "lf_high": 105.0,
            "lf_n_reports": 3,
            "lf_confidence": "good",
            "lf_possible_change": False,
            "lf_median_wait_min": None,
            "ls_schedule_type": "on_demand",
            "ls_params": {},
        },
        # Bus from C -> D (after walking transfer B -> C)
        {
            "id": "leg-bus-cd",
            "from_stop": "stop-c",
            "to_stop": "stop-d",
            "mode": "city_bus",
            "fare_basis": "per_person",
            "fare_type": "tariff_card",
            "official_fare": 7.0,
            "seed_fare_low": None,
            "seed_fare_high": None,
            "typical_minutes": 6,
            "reliability": 0.94,
            "directions": [{"en": "Take S12 bus", "bn": "এস১২ বাস ধরুন"}],
            "lf_median": None,
            "lf_low": None,
            "lf_high": None,
            "lf_n_reports": 0,
            "lf_confidence": None,
            "lf_possible_change": False,
            "lf_median_wait_min": None,
            "ls_schedule_type": "frequency",
            "ls_params": {"interval_min": 6},
        },
        # Direct metro from A -> D (0 transfers, high reliability, higher fare)
        {
            "id": "leg-metro-ad",
            "from_stop": "stop-a",
            "to_stop": "stop-d",
            "mode": "metro",
            "fare_basis": "per_person",
            "fare_type": "fixed",
            "official_fare": 95.0,
            "seed_fare_low": None,
            "seed_fare_high": None,
            "typical_minutes": 16,
            "reliability": 0.98,
            "directions": [{"en": "Take Green Line metro", "bn": "গ্রিন লাইন মেট্রো ধরুন"}],
            "lf_median": None,
            "lf_low": None,
            "lf_high": None,
            "lf_n_reports": 0,
            "lf_confidence": None,
            "lf_possible_change": False,
            "lf_median_wait_min": None,
            "ls_schedule_type": None,
            "ls_params": {},
        },
        # Direct yellow taxi from A -> D (fastest, expensive, 0 transfers)
        {
            "id": "leg-taxi-ad",
            "from_stop": "stop-a",
            "to_stop": "stop-d",
            "mode": "yellow_taxi",
            "fare_basis": "per_vehicle",
            "fare_type": "metered",
            "official_fare": None,
            "seed_fare_low": 330,
            "seed_fare_high": 390,
            "typical_minutes": 12,
            "reliability": 0.70,
            "directions": [{"en": "Board taxi", "bn": "ট্যাক্সি নিন"}],
            "lf_median": 360.0,
            "lf_low": 330.0,
            "lf_high": 390.0,
            "lf_n_reports": 6,
            "lf_confidence": "strong",
            "lf_possible_change": False,
            "lf_median_wait_min": None,
            "ls_schedule_type": "on_demand",
            "ls_params": {},
        },
    ]

    transfers = [
        {
            "from_stop": "stop-b",
            "to_stop": "stop-c",
            "walk_minutes": 2,
            "step_free": True,
            "directions": [{"en": "Walk 150m to bus stand", "bn": "১৫০ মিটার হাঁটুন"}],
        }
    ]
    return build_graph_from_data(stops, legs, transfers)


def test_parallel_legs_and_walking_transfer_and_per_vehicle_group_size() -> None:
    graph = make_fixture_graph()
    req = SearchRequest(
        origin=StopPoint(stop_id="stop-a"),
        destination=StopPoint(stop_id="stop-d"),
        preference="cheapest",
        group_size=3,
    )

    journeys = find_journeys(graph, req)

    assert len(journeys) >= 3
    labels = {j.label for j in journeys if j.label is not None}
    assert labels == {"Cheapest", "Fastest", "Best overall"}

    # Cheapest path is toto (8) + walk transfer (3 min) + bus (7) = true_cost 15, ticket_total 7
    cheapest = next(j for j in journeys if j.label == "Cheapest")
    assert cheapest.fare.true_cost == 15.0
    assert cheapest.fare.ticket_total == 7.0
    assert cheapest.transfers == 1
    assert [leg.mode for leg in cheapest.legs] == ["toto", "walk", "city_bus"]
    assert cheapest.legs[0].wait_minutes == 2  # fills_up median_wait_min=2
    assert cheapest.legs[2].wait_minutes == 3  # frequency interval_min=6 -> 3

    # Per-vehicle taxi (median 360) divided by group_size=3 -> 120 per person, ticket_total 0
    fastest = next(j for j in journeys if j.label == "Fastest")
    assert fastest.legs[0].mode == "yellow_taxi"
    assert fastest.fare.true_cost == 120.0
    assert fastest.fare.ticket_total == 0.0
    assert fastest.fare.low == 110.0
    assert fastest.fare.high == 130.0


def test_cheapest_fastest_comfortable_give_different_top_results() -> None:
    graph = make_fixture_graph()

    top_cheapest = find_journeys(
        graph,
        SearchRequest(
            origin=StopPoint(stop_id="stop-a"),
            destination=StopPoint(stop_id="stop-d"),
            preference="cheapest",
            group_size=1,
        ),
    )[0]
    top_fastest = find_journeys(
        graph,
        SearchRequest(
            origin=StopPoint(stop_id="stop-a"),
            destination=StopPoint(stop_id="stop-d"),
            preference="fastest",
            group_size=1,
        ),
    )[0]
    top_comfortable = find_journeys(
        graph,
        SearchRequest(
            origin=StopPoint(stop_id="stop-a"),
            destination=StopPoint(stop_id="stop-d"),
            preference="comfortable",
            group_size=1,
        ),
    )[0]

    assert top_cheapest.legs[0].mode == "toto"
    assert top_fastest.legs[0].mode == "yellow_taxi"
    assert top_comfortable.legs[0].mode == "metro"
    assert top_comfortable.legs[0].wait_minutes == 6  # metro no-schedule wait=6


def test_coord_snapping_adds_walk_and_out_of_radius_returns_empty() -> None:
    graph = make_fixture_graph()

    near_journeys = find_journeys(
        graph,
        SearchRequest(
            origin=CoordPoint(lat=22.5700, lng=88.3708),  # ~50m from stop-a
            destination=StopPoint(stop_id="stop-d"),
            preference="cheapest",
            group_size=1,
        ),
    )
    assert len(near_journeys) >= 1
    assert near_journeys[0].legs[0].mode == "walk"
    assert near_journeys[0].legs[0].leg_id is None

    far_journeys = find_journeys(
        graph,
        SearchRequest(
            origin=CoordPoint(lat=28.6139, lng=77.2090),  # New Delhi
            destination=StopPoint(stop_id="stop-d"),
            preference="cheapest",
            group_size=1,
        ),
    )
    assert far_journeys == []
