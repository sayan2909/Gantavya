function escapeLike(value) {
  return value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

export async function autocompleteStops(conn, query, limit = 6) {
  const qLower = query.trim().toLowerCase();
  const prefixPattern = `${escapeLike(qLower)}%`;
  const res = await conn.query(
    `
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
        LOWER(name) LIKE $1 ESCAPE '\\'
        OR search_text LIKE $2 ESCAPE '\\'
        OR similarity(search_text, $3) > 0.15
      )
    ORDER BY
      CASE
        WHEN LOWER(name) LIKE $4 ESCAPE '\\' OR search_text LIKE $5 ESCAPE '\\' THEN 0
        ELSE 1
      END ASC,
      similarity(search_text, $6) DESC,
      name ASC
    LIMIT $7
    `,
    [prefixPattern, prefixPattern, qLower, prefixPattern, prefixPattern, qLower, limit],
  );
  return res.rows;
}

export async function findNearStops(
  conn,
  lat,
  lng,
  radiusM = 1000.0,
  stopType = null,
  limit = 20,
) {
  const res = await conn.query(
    `
    SELECT
      id::text AS id,
      name,
      name_bn,
      type,
      ST_Y(location::geometry) AS lat,
      ST_X(location::geometry) AS lng,
      ST_Distance(location, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) AS distance_m,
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
        ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography,
        $5
      )
      AND ($6::text IS NULL OR type = $7)
    ORDER BY distance_m ASC
    LIMIT $8
    `,
    [lng, lat, lng, lat, radiusM, stopType, stopType, limit],
  );
  return res.rows;
}

export async function getStopById(conn, stopId) {
  const res = await conn.query(
    `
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
    WHERE id = $1::uuid AND status = 'verified'
    `,
    [stopId],
  );
  return res.rows[0] ?? null;
}

export async function getOutgoingLegsForStop(conn, stopId) {
  const res = await conn.query(
    `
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
    WHERE l.from_stop = $1::uuid AND l.status = 'verified'
    ORDER BY l.typical_minutes ASC, l.mode ASC
    `,
    [stopId],
  );
  return res.rows;
}

export async function getRecentFaresForStop(conn, stopId, limit = 20) {
  const res = await conn.query(
    `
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
    WHERE l.from_stop = $1::uuid
      AND l.status = 'verified'
      AND fo.status = 'accepted'
    ORDER BY fo.traveled_at DESC
    LIMIT $2
    `,
    [stopId, limit],
  );
  return res.rows;
}

export async function getLegById(conn, legId) {
  const res = await conn.query(
    `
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
    WHERE l.id = $1::uuid AND l.status = 'verified'
    `,
    [legId],
  );
  return res.rows[0] ?? null;
}

export async function getFareHistoryForLeg(conn, legId, limit = 30) {
  const res = await conn.query(
    `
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
    WHERE leg_id = $1::uuid AND status = 'accepted'
    ORDER BY traveled_at DESC
    LIMIT $2
    `,
    [legId, limit],
  );
  return res.rows;
}

export async function listHubStops(conn) {
  const res = await conn.query(
    `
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
    `,
  );
  return res.rows;
}

export async function getCoverageStats(conn, zone = "all") {
  const filterByZone = zone && zone !== "all";
  const countsRes = filterByZone
    ? await conn.query(
        `
        SELECT
          (SELECT COUNT(*) FROM stops WHERE status = 'verified' AND zone = $1) AS stops_count,
          (
            SELECT COUNT(*)
            FROM legs l
            JOIN stops s ON s.id = l.from_stop
            WHERE l.status = 'verified' AND s.zone = $2
          ) AS legs_count,
          (
            SELECT COUNT(*)
            FROM fare_observations fo
            JOIN legs l ON l.id = fo.leg_id
            JOIN stops s ON s.id = l.from_stop
            WHERE fo.status = 'accepted' AND l.status = 'verified' AND s.zone = $3
          ) AS fare_observations_count,
          (
            SELECT COUNT(*)
            FROM route_pages rp
            JOIN stops s ON s.id = rp.from_stop
            WHERE s.zone = $4
          ) AS route_pages_count
        `,
        [zone, zone, zone, zone],
      )
    : await conn.query(
        `
        SELECT
          (SELECT COUNT(*) FROM stops WHERE status = 'verified') AS stops_count,
          (SELECT COUNT(*) FROM legs WHERE status = 'verified') AS legs_count,
          (
            SELECT COUNT(*)
            FROM fare_observations fo
            JOIN legs l ON l.id = fo.leg_id
            WHERE fo.status = 'accepted' AND l.status = 'verified'
          ) AS fare_observations_count,
          (SELECT COUNT(*) FROM route_pages) AS route_pages_count
        `,
      );

  const mixRes = filterByZone
    ? await conn.query(
        `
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
        WHERE l.status = 'verified' AND s.zone = $1
        GROUP BY 1
        `,
        [zone],
      )
    : await conn.query(
        `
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
        LEFT JOIN leg_fares lf ON lf.leg_id = l.id
        WHERE l.status = 'verified'
        GROUP BY 1
        `,
      );

  const modeRangesRes = await conn.query(
    `
    SELECT
      l.mode,
      COUNT(*)::int AS leg_count,
      MIN(COALESCE(lf.low, lf.median, l.official_fare, l.seed_fare_low)) AS min_fare,
      MAX(COALESCE(lf.high, lf.median, l.official_fare, l.seed_fare_high)) AS max_fare
    FROM legs l
    LEFT JOIN leg_fares lf ON lf.leg_id = l.id
    WHERE l.status = 'verified' AND l.mode <> 'walk'
    GROUP BY l.mode
    ORDER BY leg_count DESC, l.mode ASC
    `,
  );

  return {
    zone: filterByZone ? zone : "kolkata",
    ...(countsRes.rows[0] || {}),
    mix_rows: mixRes.rows,
    mode_ranges: modeRangesRes.rows,
  };
}
