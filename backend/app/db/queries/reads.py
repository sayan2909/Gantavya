from typing import Any
from uuid import UUID

from psycopg import Connection


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def autocomplete_stops(conn: Connection, query: str, limit: int = 6) -> list[dict[str, Any]]:
    """Search verified stops using prefix match and pg_trgm similarity."""
    q_lower = query.strip().lower()
    prefix_pattern = f"{_escape_like(q_lower)}%"
    return conn.execute(
        """
        SELECT
            id::text AS id,
            name,
            name_bn,
            type,
            landmark_hint,
            landmark_hint_bn,
            ST_Y(location::geometry) AS lat,
            ST_X(location::geometry) AS lng
        FROM stops
        WHERE status = 'verified'
          AND (
            LOWER(name) LIKE %s ESCAPE '\\'
            OR search_text LIKE %s ESCAPE '\\'
            OR similarity(search_text, %s) > 0.15
          )
        ORDER BY
            CASE
                WHEN LOWER(name) LIKE %s ESCAPE '\\' OR search_text LIKE %s ESCAPE '\\' THEN 0
                ELSE 1
            END ASC,
            similarity(search_text, %s) DESC,
            name ASC
        LIMIT %s
        """,
        (
            prefix_pattern,
            prefix_pattern,
            q_lower,
            prefix_pattern,
            prefix_pattern,
            q_lower,
            limit,
        ),
    ).fetchall()


def find_near_stops(
    conn: Connection,
    lat: float,
    lng: float,
    radius_m: float = 1000.0,
    stop_type: str | None = None,
    limit: int = 20,
) -> list[dict[str, Any]]:
    """Return verified stops within radius_m of (lat, lng) ordered by distance."""
    return conn.execute(
        """
        SELECT
            id::text AS id,
            name,
            name_bn,
            type,
            ST_Y(location::geometry) AS lat,
            ST_X(location::geometry) AS lng,
            ST_Distance(location, ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography) AS distance_m,
            landmark_hint,
            landmark_hint_bn,
            photo_urls,
            zone,
            region_code,
            last_verified_at
        FROM stops
        WHERE status = 'verified'
          AND ST_DWithin(
              location,
              ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography,
              %s
          )
          AND (%s::text IS NULL OR type = %s)
        ORDER BY distance_m ASC
        LIMIT %s
        """,
        (lng, lat, lng, lat, radius_m, stop_type, stop_type, limit),
    ).fetchall()


def get_stop_by_id(conn: Connection, stop_id: UUID) -> dict[str, Any] | None:
    """Fetch a single verified stop by id."""
    return conn.execute(
        """
        SELECT
            id::text AS id,
            name,
            name_bn,
            aliases,
            type,
            ST_Y(location::geometry) AS lat,
            ST_X(location::geometry) AS lng,
            landmark_hint,
            landmark_hint_bn,
            photo_urls,
            zone,
            region_code,
            last_verified_at
        FROM stops
        WHERE id = %s AND status = 'verified'
        """,
        (stop_id,),
    ).fetchone()


def get_outgoing_legs_for_stop(conn: Connection, stop_id: UUID) -> list[dict[str, Any]]:
    """Fetch verified outgoing legs from a stop along with fares and schedules."""
    return conn.execute(
        """
        SELECT
            l.id::text AS id,
            l.mode,
            l.operator,
            l.vehicle_type,
            l.fare_basis,
            l.fare_type,
            l.official_fare,
            l.seed_fare_low,
            l.seed_fare_high,
            l.typical_minutes,
            l.distance_km,
            l.reliability,
            l.last_verified_at,
            ts.id::text AS to_id,
            ts.name AS to_name,
            ts.name_bn AS to_name_bn,
            ST_Y(ts.location::geometry) AS to_lat,
            ST_X(ts.location::geometry) AS to_lng,
            ts.landmark_hint AS to_landmark_hint,
            ts.landmark_hint_bn AS to_landmark_hint_bn,
            lf.median AS lf_median,
            lf.low AS lf_low,
            lf.high AS lf_high,
            lf.n_reports AS lf_n_reports,
            lf.confidence AS lf_confidence,
            lf.possible_change AS lf_possible_change,
            ls.schedule_type AS ls_schedule_type,
            ls.params AS ls_params
        FROM legs l
        JOIN stops ts ON ts.id = l.to_stop AND ts.status = 'verified'
        LEFT JOIN leg_fares lf ON lf.leg_id = l.id
        LEFT JOIN leg_schedules ls ON ls.leg_id = l.id
        WHERE l.from_stop = %s AND l.status = 'verified'
        ORDER BY l.typical_minutes ASC, l.mode ASC
        """,
        (stop_id,),
    ).fetchall()


def get_recent_fares_for_stop(
    conn: Connection,
    stop_id: UUID,
    limit: int = 20,
) -> list[dict[str, Any]]:
    """Fetch recent accepted fare observations on outgoing legs from stop_id."""
    return conn.execute(
        """
        SELECT
            fo.id::text AS id,
            fo.leg_id::text AS leg_id,
            fo.amount,
            fo.fare_basis,
            fo.vehicle_type,
            fo.time_band,
            fo.traveled_at,
            fo.source
        FROM fare_observations fo
        JOIN legs l ON l.id = fo.leg_id
        WHERE l.from_stop = %s
          AND l.status = 'verified'
          AND fo.status = 'accepted'
        ORDER BY fo.traveled_at DESC
        LIMIT %s
        """,
        (stop_id, limit),
    ).fetchall()


def get_leg_by_id(conn: Connection, leg_id: UUID) -> dict[str, Any] | None:
    """Fetch a verified leg with endpoint stop refs, leg_fares, and schedule."""
    return conn.execute(
        """
        SELECT
            l.id::text AS id,
            l.mode,
            l.operator,
            l.vehicle_type,
            l.fare_basis,
            l.fare_type,
            l.official_fare,
            l.seed_fare_low,
            l.seed_fare_high,
            l.typical_minutes,
            l.distance_km,
            l.reliability,
            l.directions,
            l.notes,
            l.last_verified_at,
            fs.id::text AS from_id,
            fs.name AS from_name,
            fs.name_bn AS from_name_bn,
            ST_Y(fs.location::geometry) AS from_lat,
            ST_X(fs.location::geometry) AS from_lng,
            fs.landmark_hint AS from_landmark_hint,
            fs.landmark_hint_bn AS from_landmark_hint_bn,
            ts.id::text AS to_id,
            ts.name AS to_name,
            ts.name_bn AS to_name_bn,
            ST_Y(ts.location::geometry) AS to_lat,
            ST_X(ts.location::geometry) AS to_lng,
            ts.landmark_hint AS to_landmark_hint,
            ts.landmark_hint_bn AS to_landmark_hint_bn,
            lf.median AS lf_median,
            lf.low AS lf_low,
            lf.high AS lf_high,
            lf.n_reports AS lf_n_reports,
            lf.confidence AS lf_confidence,
            lf.possible_change AS lf_possible_change,
            ls.schedule_type AS ls_schedule_type,
            ls.params AS ls_params
        FROM legs l
        JOIN stops fs ON fs.id = l.from_stop AND fs.status = 'verified'
        JOIN stops ts ON ts.id = l.to_stop AND ts.status = 'verified'
        LEFT JOIN leg_fares lf ON lf.leg_id = l.id
        LEFT JOIN leg_schedules ls ON ls.leg_id = l.id
        WHERE l.id = %s AND l.status = 'verified'
        """,
        (leg_id,),
    ).fetchone()


def get_fare_history_for_leg(
    conn: Connection,
    leg_id: UUID,
    limit: int = 30,
) -> list[dict[str, Any]]:
    """Fetch recent accepted fare observations for a single leg."""
    return conn.execute(
        """
        SELECT
            id::text AS id,
            leg_id::text AS leg_id,
            amount,
            fare_basis,
            vehicle_type,
            time_band,
            traveled_at,
            source
        FROM fare_observations
        WHERE leg_id = %s AND status = 'accepted'
        ORDER BY traveled_at DESC
        LIMIT %s
        """,
        (leg_id, limit),
    ).fetchall()


def list_hub_stops(conn: Connection) -> list[dict[str, Any]]:
    """Fetch verified major hub stops with outgoing leg counts."""
    return conn.execute(
        """
        SELECT
            s.id::text AS id,
            s.name,
            s.name_bn,
            s.type,
            ST_Y(s.location::geometry) AS lat,
            ST_X(s.location::geometry) AS lng,
            s.landmark_hint,
            s.landmark_hint_bn,
            s.photo_urls,
            s.zone,
            COUNT(l.id) AS outgoing_leg_count
        FROM stops s
        LEFT JOIN legs l ON l.from_stop = s.id AND l.status = 'verified'
        WHERE s.status = 'verified'
          AND s.type IN ('station', 'airport', 'bus_terminus')
        GROUP BY s.id
        ORDER BY outgoing_leg_count DESC, s.name ASC
        """
    ).fetchall()


def get_coverage_stats(conn: Connection, zone: str = "kolkata") -> dict[str, Any]:
    """Return verified counts and confidence mix for the launch zone."""
    counts = conn.execute(
        """
        SELECT
            (SELECT COUNT(*) FROM stops WHERE status = 'verified' AND zone = %s) AS stops_count,
            (
                SELECT COUNT(*)
                FROM legs l
                JOIN stops s ON s.id = l.from_stop
                WHERE l.status = 'verified' AND s.zone = %s
            ) AS legs_count,
            (
                SELECT COUNT(*)
                FROM fare_observations fo
                JOIN legs l ON l.id = fo.leg_id
                JOIN stops s ON s.id = l.from_stop
                WHERE fo.status = 'accepted' AND l.status = 'verified' AND s.zone = %s
            ) AS fare_observations_count,
            (
                SELECT COUNT(*)
                FROM route_pages rp
                JOIN stops s ON s.id = rp.from_stop
                WHERE s.zone = %s
            ) AS route_pages_count
        """,
        (zone, zone, zone, zone),
    ).fetchone()

    mix_rows = conn.execute(
        """
        SELECT
            COALESCE(
                lf.confidence,
                CASE
                    WHEN l.fare_type IN ('fixed', 'tariff_card') AND l.official_fare IS NOT NULL
                        THEN 'official'
                    ELSE 'unverified'
                END
            ) AS confidence,
            COUNT(*) AS cnt
        FROM legs l
        JOIN stops s ON s.id = l.from_stop
        LEFT JOIN leg_fares lf ON lf.leg_id = l.id
        WHERE l.status = 'verified' AND s.zone = %s
        GROUP BY 1
        """,
        (zone,),
    ).fetchall()

    return {
        "zone": zone,
        **(counts or {}),
        "mix_rows": mix_rows,
    }
