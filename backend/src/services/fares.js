export const WINDOW_DAYS = 180;
export const RECENT_CHANGE_DAYS = 21;
export const OFFICIAL_CHANGE_DAYS = 30;
export const OFFICIAL_DIFF_THRESHOLD = 0.15;
export const OFFICIAL_DIFF_MIN_REPORTS = 3;
export const DECAY_HALF_LIFE_DAYS = 90.0;
export const WEIGHT_ANON_COMMUNITY = 0.3;
export const WEIGHT_TRUSTED = 1.0;
export const SANITY_MIN_RATIO = 0.3;
export const SANITY_MAX_RATIO = 3.0;
export const IQR_MULTIPLIER = 1.5;
export const IQR_MIN_OBS = 5;
export const SPREAD_MAX_RATIO = 0.5;
export const GOOD_MIN_REPORTERS = 3;
export const STRONG_MIN_REPORTERS = 6;
export const STRONG_MIN_NON_ADMIN = 3;
export const CHANGE_MIN_REPORTS = 3;
export const CHANGE_MAX_BAND_RATIO = 0.2;
export const CHANGE_DIFF_RATIO = 0.15;
export const OFFICIAL_FARE_TYPES = new Set(["fixed", "tariff_card"]);
export const TRUST_BASE = 1.0;
export const TRUST_MIN = 0.1;
export const TRUST_MAX = 2.0;
export const TRUST_GOOD_STEP = 0.05;
export const TRUST_REJECT_PENALTY = 0.2;
export const TRUST_ACCURACY_BAND = 0.15;

function round2(n) {
  return Math.round(n * 100) / 100;
}

function toDate(val) {
  return val instanceof Date ? val : new Date(val);
}

function stdMedian(values) {
  if (values.length === 0) throw new Error("Cannot compute median of empty sequence");
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2.0;
}

export function computeObservationWeight(obs, now) {
  const ageMs = Math.max(0, toDate(now).getTime() - toDate(obs.traveled_at).getTime());
  const ageDays = ageMs / 86_400_000;
  const decay = 0.5 ** (ageDays / DECAY_HALF_LIFE_DAYS);

  let base;
  if (obs.source === "admin" || obs.source === "trip_feedback") {
    base = WEIGHT_TRUSTED;
  } else if (obs.user_id !== null && obs.user_id !== undefined && obs.weight !== null && obs.weight !== undefined) {
    base = Number(obs.weight);
  } else {
    base = WEIGHT_ANON_COMMUNITY;
  }
  return base * decay;
}

export function weightedMedian(pairs) {
  if (!pairs || pairs.length === 0) {
    throw new Error("Cannot compute weighted median of empty sequence");
  }
  const sortedPairs = [...pairs].sort((a, b) => a[0] - b[0]);
  const totalWeight = sortedPairs.reduce((sum, [, w]) => sum + w, 0);
  if (totalWeight <= 0) {
    return stdMedian(sortedPairs.map(([v]) => v));
  }

  const midpoint = totalWeight / 2.0;
  let cumulative = 0.0;
  for (let idx = 0; idx < sortedPairs.length; idx++) {
    const [val, weight] = sortedPairs[idx];
    cumulative += weight;
    if (cumulative > midpoint) {
      return Number(val);
    }
    if (cumulative === midpoint && idx + 1 < sortedPairs.length) {
      return Number((val + sortedPairs[idx + 1][0]) / 2.0);
    }
  }
  return Number(sortedPairs[sortedPairs.length - 1][0]);
}

export function percentile(sortedValues, p) {
  if (!sortedValues || sortedValues.length === 0) {
    throw new Error("Cannot compute percentile of empty sequence");
  }
  if (sortedValues.length === 1) {
    return Number(sortedValues[0]);
  }
  const rank = (p / 100.0) * (sortedValues.length - 1);
  const lowIdx = Math.floor(rank);
  const highIdx = Math.min(lowIdx + 1, sortedValues.length - 1);
  const frac = rank - lowIdx;
  return Number(sortedValues[lowIdx] * (1.0 - frac) + sortedValues[highIdx] * frac);
}

function referenceFare(leg) {
  if (leg.current_median !== null && leg.current_median !== undefined && leg.current_median > 0) {
    return Number(leg.current_median);
  }
  if (
    leg.seed_fare_low !== null &&
    leg.seed_fare_low !== undefined &&
    leg.seed_fare_high !== null &&
    leg.seed_fare_high !== undefined
  ) {
    const midpoint = (Number(leg.seed_fare_low) + Number(leg.seed_fare_high)) / 2.0;
    return midpoint > 0 ? midpoint : null;
  }
  return null;
}

function seedResult(leg, medianWaitMin, heldIds) {
  let low = null;
  let high = null;
  let med = null;
  if (
    leg.seed_fare_low !== null &&
    leg.seed_fare_low !== undefined &&
    leg.seed_fare_high !== null &&
    leg.seed_fare_high !== undefined
  ) {
    low = round2(Number(leg.seed_fare_low));
    high = round2(Number(leg.seed_fare_high));
    med = round2((low + high) / 2.0);
  }
  return {
    leg_id: leg.id,
    median: med,
    low,
    high,
    n_reports: 0,
    n_distinct_reporters: 0,
    confidence: "unverified",
    possible_change: false,
    median_wait_min: medianWaitMin,
    held_observation_ids: heldIds,
    create_fare_change_report: false,
  };
}

function dropIqrOutliers(obsList) {
  if (obsList.length < IQR_MIN_OBS) return obsList;
  const amounts = obsList.map((o) => Number(o.amount)).sort((a, b) => a - b);
  const q1 = percentile(amounts, 25.0);
  const q3 = percentile(amounts, 75.0);
  const iqr = q3 - q1;
  const lower = q1 - IQR_MULTIPLIER * iqr;
  const upper = q3 + IQR_MULTIPLIER * iqr;
  const kept = obsList.filter((o) => {
    const amt = Number(o.amount);
    return amt >= lower && amt <= upper;
  });
  return kept.length > 0 ? kept : obsList;
}

function computeRange(obsList) {
  const amounts = obsList.map((o) => Number(o.amount)).sort((a, b) => a - b);
  if (amounts.length >= IQR_MIN_OBS) {
    return [round2(percentile(amounts, 25.0)), round2(percentile(amounts, 75.0))];
  }
  return [round2(amounts[0]), round2(amounts[amounts.length - 1])];
}

function reporterKey(obs) {
  if (obs.user_id) return `user:${obs.user_id}`;
  if (obs.device_id) return `device:${obs.device_id}`;
  return null;
}

function computeConfidence(obsList, medianVal, lowVal, highVal) {
  const nonAdminKeys = new Set();
  const allKeys = new Set();
  for (const obs of obsList) {
    const key = reporterKey(obs);
    if (!key) continue;
    allKeys.add(key);
    if (obs.source !== "admin") {
      nonAdminKeys.add(key);
    }
  }

  const nDistinct = allKeys.size;
  const spreadOk = medianVal > 0 && (highVal - lowVal) / medianVal <= SPREAD_MAX_RATIO;

  if (
    nDistinct >= STRONG_MIN_REPORTERS &&
    nonAdminKeys.size >= STRONG_MIN_NON_ADMIN &&
    spreadOk
  ) {
    return ["strong", nDistinct];
  }
  if (nDistinct >= GOOD_MIN_REPORTERS && spreadOk) {
    return ["good", nDistinct];
  }
  return ["early", nDistinct];
}

function computeWaitMedian(observations) {
  const waits = observations
    .filter((o) => o.status === "accepted" && o.waited_min !== null && o.waited_min !== undefined && o.waited_min >= 0)
    .map((o) => Number(o.waited_min));
  if (waits.length === 0) return null;
  return round2(stdMedian(waits));
}

export function aggregateLegFare(leg, observations, { now = new Date() } = {}) {
  const refNow = toDate(now);
  const acceptedMatching = observations.filter(
    (o) => o.status === "accepted" && o.fare_basis === leg.fare_basis,
  );
  const medianWait = computeWaitMedian(acceptedMatching);

  if (OFFICIAL_FARE_TYPES.has(leg.fare_type) && leg.official_fare !== null && leg.official_fare !== undefined) {
    const official = round2(Number(leg.official_fare));
    const cutoff30 = refNow.getTime() - OFFICIAL_CHANGE_DAYS * 86_400_000;
    const differing = acceptedMatching.filter(
      (o) =>
        toDate(o.traveled_at).getTime() >= cutoff30 &&
        official > 0 &&
        Math.abs(Number(o.amount) - official) / official > OFFICIAL_DIFF_THRESHOLD,
    );
    const distinctKeys = new Set();
    for (const o of acceptedMatching) {
      const k = reporterKey(o);
      if (k !== null) distinctKeys.add(k);
    }
    return {
      leg_id: leg.id,
      median: official,
      low: official,
      high: official,
      n_reports: acceptedMatching.length,
      n_distinct_reporters: distinctKeys.size,
      confidence: "official",
      possible_change: false,
      median_wait_min: medianWait,
      held_observation_ids: [],
      create_fare_change_report: differing.length >= OFFICIAL_DIFF_MIN_REPORTS,
    };
  }

  const cutoff180 = refNow.getTime() - WINDOW_DAYS * 86_400_000;
  const windowObs = acceptedMatching.filter((o) => toDate(o.traveled_at).getTime() >= cutoff180);
  if (windowObs.length === 0) {
    return seedResult(leg, medianWait, []);
  }

  const reference = referenceFare(leg);
  const heldIds = [];
  const saneObs = [];
  for (const obs of windowObs) {
    const amt = Number(obs.amount);
    if (
      reference !== null &&
      (amt < SANITY_MIN_RATIO * reference || amt > SANITY_MAX_RATIO * reference)
    ) {
      heldIds.push(obs.id);
    } else {
      saneObs.push(obs);
    }
  }

  if (saneObs.length === 0) {
    return seedResult(leg, medianWait, heldIds);
  }

  const filtered = dropIqrOutliers(saneObs);
  const weightedPairs = filtered.map((o) => [Number(o.amount), computeObservationWeight(o, refNow)]);
  const overallMedian = round2(weightedMedian(weightedPairs));
  const [lowVal, highVal] = computeRange(filtered);
  const [confidence, nDistinct] = computeConfidence(filtered, overallMedian, lowVal, highVal);

  let finalMedian = overallMedian;
  let finalLow = lowVal;
  let finalHigh = highVal;
  let possibleChange = false;

  const cutoff21 = refNow.getTime() - RECENT_CHANGE_DAYS * 86_400_000;
  const recentObs = saneObs.filter((o) => toDate(o.traveled_at).getTime() >= cutoff21);
  if (recentObs.length >= CHANGE_MIN_REPORTS) {
    const recentPairs = recentObs.map((o) => [Number(o.amount), computeObservationWeight(o, refNow)]);
    const recentMed = round2(weightedMedian(recentPairs));
    const recentAmounts = recentObs.map((o) => Number(o.amount));
    const minRecent = Math.min(...recentAmounts);
    const maxRecent = Math.max(...recentAmounts);
    const bandOk = recentMed > 0 && maxRecent - minRecent <= CHANGE_MAX_BAND_RATIO * recentMed;
    const diffOk =
      overallMedian > 0 && Math.abs(recentMed - overallMedian) / overallMedian >= CHANGE_DIFF_RATIO;
    if (bandOk && diffOk) {
      finalMedian = recentMed;
      [finalLow, finalHigh] = computeRange(recentObs);
      possibleChange = true;
    }
  }

  return {
    leg_id: leg.id,
    median: finalMedian,
    low: finalLow,
    high: finalHigh,
    n_reports: filtered.length,
    n_distinct_reporters: nDistinct,
    confidence,
    possible_change: possibleChange,
    median_wait_min: medianWait,
    held_observation_ids: heldIds,
    create_fare_change_report: false,
  };
}

function rowToLegInput(row) {
  return {
    id: String(row.id),
    fare_basis: String(row.fare_basis),
    fare_type: String(row.fare_type),
    official_fare:
      row.official_fare !== null && row.official_fare !== undefined ? Number(row.official_fare) : null,
    seed_fare_low:
      row.seed_fare_low !== null && row.seed_fare_low !== undefined ? Number(row.seed_fare_low) : null,
    seed_fare_high:
      row.seed_fare_high !== null && row.seed_fare_high !== undefined ? Number(row.seed_fare_high) : null,
    current_median:
      row.current_median !== null && row.current_median !== undefined ? Number(row.current_median) : null,
  };
}

function rowToObservationInput(row) {
  const context = row.context && typeof row.context === "object" ? row.context : {};
  const waitedRaw = context.waited_min;
  return {
    id: String(row.id),
    leg_id: String(row.leg_id),
    amount: Number(row.amount),
    fare_basis: String(row.fare_basis),
    traveled_at: row.traveled_at,
    source: String(row.source),
    device_id: row.device_id ?? null,
    status: String(row.status),
    waited_min: waitedRaw !== null && waitedRaw !== undefined ? Number(waitedRaw) : null,
    user_id: row.user_id !== null && row.user_id !== undefined ? String(row.user_id) : null,
    weight: row.weight !== null && row.weight !== undefined ? Number(row.weight) : null,
  };
}

export function computeUserTrustScore(observations, legMedians, modAcceptedIds) {
  let score = TRUST_BASE;
  for (const obs of observations) {
    if (obs.status === "accepted") {
      const med = legMedians instanceof Map ? legMedians.get(obs.leg_id) : legMedians[obs.leg_id];
      const accurate =
        med !== null &&
        med !== undefined &&
        med > 0 &&
        Math.abs(Number(obs.amount) - med) / med <= TRUST_ACCURACY_BAND;
      if (accurate || modAcceptedIds.has(obs.id)) {
        score += TRUST_GOOD_STEP;
      }
    } else if (obs.status === "rejected") {
      score -= TRUST_REJECT_PENALTY;
    }
  }
  return round2(Math.min(TRUST_MAX, Math.max(TRUST_MIN, score)));
}

async function recomputeUserTrustScores(conn, legMedians) {
  const userObsRes = await conn.query(
    `
    SELECT
      id::text AS id,
      leg_id::text AS leg_id,
      amount,
      fare_basis,
      traveled_at,
      source,
      device_id,
      status,
      context,
      weight,
      user_id::text AS user_id
    FROM fare_observations
    WHERE user_id IS NOT NULL
    `,
  );
  if (userObsRes.rows.length === 0) return 0;

  const modRes = await conn.query(
    `
    SELECT target_id::text AS target_id
    FROM audit_log
    WHERE action = 'fare_accepted' AND target_id IS NOT NULL
    `,
  );
  const modAcceptedIds = new Set(modRes.rows.map((r) => String(r.target_id)));

  const byUser = new Map();
  for (const row of userObsRes.rows) {
    const obs = rowToObservationInput(row);
    if (obs.user_id) {
      if (!byUser.has(obs.user_id)) byUser.set(obs.user_id, []);
      byUser.get(obs.user_id).push(obs);
    }
  }

  for (const [uid, obsList] of byUser.entries()) {
    const newScore = computeUserTrustScore(obsList, legMedians, modAcceptedIds);
    await conn.query("UPDATE users SET trust_score = $1 WHERE id = $2::uuid", [newScore, uid]);
  }
  return byUser.size;
}

async function cleanupExpiredAuthTokens(conn) {
  await conn.query("DELETE FROM email_otps WHERE expires_at < now()");
  await conn.query("DELETE FROM refresh_tokens WHERE expires_at < now()");
}

export async function recomputeLeg(conn, legId, { now = new Date() } = {}) {
  return recomputeAll(conn, { legIds: [legId], now });
}

export async function recomputeAll(conn, { legIds = null, now = new Date() } = {}) {
  const refNow = toDate(now);

  let legRows;
  let obsRows;

  if (legIds !== null) {
    const legRes = await conn.query(
      `
      SELECT
        l.id::text AS id,
        l.fare_basis,
        l.fare_type,
        l.official_fare,
        l.seed_fare_low,
        l.seed_fare_high,
        lf.median AS current_median
      FROM legs l
      LEFT JOIN leg_fares lf ON lf.leg_id = l.id
      WHERE l.id = ANY($1::uuid[])
      `,
      [legIds],
    );
    const obsRes = await conn.query(
      `
      SELECT
        id::text AS id,
        leg_id::text AS leg_id,
        amount,
        fare_basis,
        traveled_at,
        source,
        device_id,
        status,
        context,
        weight,
        user_id::text AS user_id
      FROM fare_observations
      WHERE leg_id = ANY($1::uuid[])
        AND status = 'accepted'
      `,
      [legIds],
    );
    legRows = legRes.rows;
    obsRows = obsRes.rows;
  } else {
    const legRes = await conn.query(
      `
      SELECT
        l.id::text AS id,
        l.fare_basis,
        l.fare_type,
        l.official_fare,
        l.seed_fare_low,
        l.seed_fare_high,
        lf.median AS current_median
      FROM legs l
      LEFT JOIN leg_fares lf ON lf.leg_id = l.id
      `,
    );
    const obsRes = await conn.query(
      `
      SELECT
        id::text AS id,
        leg_id::text AS leg_id,
        amount,
        fare_basis,
        traveled_at,
        source,
        device_id,
        status,
        context,
        weight,
        user_id::text AS user_id
      FROM fare_observations
      WHERE status = 'accepted'
      `,
    );
    legRows = legRes.rows;
    obsRows = obsRes.rows;
  }

  const obsByLeg = new Map();
  for (const row of obsRows) {
    const obs = rowToObservationInput(row);
    if (!obsByLeg.has(obs.leg_id)) obsByLeg.set(obs.leg_id, []);
    obsByLeg.get(obs.leg_id).push(obs);
  }

  let recomputed = 0;
  let heldTotal = 0;
  let reportsCreated = 0;
  const legMedians = new Map();

  await conn.transaction(async (tx) => {
    for (const legRow of legRows) {
      const leg = rowToLegInput(legRow);
      const result = aggregateLegFare(leg, obsByLeg.get(leg.id) || [], { now: refNow });
      if (result.median !== null) {
        legMedians.set(leg.id, Number(result.median));
      }

      if (result.held_observation_ids.length > 0) {
        await tx.query(
          `
          UPDATE fare_observations
          SET status = 'held'
          WHERE id = ANY($1::uuid[])
          `,
          [result.held_observation_ids],
        );
        heldTotal += result.held_observation_ids.length;
      }

      if (result.create_fare_change_report) {
        const existing = await tx.query(
          `
          SELECT 1 FROM reports
          WHERE kind = 'fare_change'
            AND target_type = 'leg'
            AND target_id = $1::uuid
            AND status = 'open'
          LIMIT 1
          `,
          [leg.id],
        );
        if (existing.rows.length === 0) {
          await tx.query(
            `
            INSERT INTO reports (kind, target_type, target_id, note, status)
            VALUES (
              'fare_change',
              'leg',
              $1::uuid,
              'Recent observations differ from official fare by >15%',
              'open'
            )
            `,
            [leg.id],
          );
          reportsCreated += 1;
        }
      }

      await tx.query(
        `
        INSERT INTO leg_fares (
          leg_id, median, low, high, n_reports, n_distinct_reporters,
          confidence, possible_change, median_wait_min, computed_at
        ) VALUES (
          $1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10
        )
        ON CONFLICT (leg_id) DO UPDATE
        SET median = EXCLUDED.median,
            low = EXCLUDED.low,
            high = EXCLUDED.high,
            n_reports = EXCLUDED.n_reports,
            n_distinct_reporters = EXCLUDED.n_distinct_reporters,
            confidence = EXCLUDED.confidence,
            possible_change = EXCLUDED.possible_change,
            median_wait_min = EXCLUDED.median_wait_min,
            computed_at = EXCLUDED.computed_at
        `,
        [
          result.leg_id,
          result.median,
          result.low,
          result.high,
          result.n_reports,
          result.n_distinct_reporters,
          result.confidence,
          result.possible_change,
          result.median_wait_min,
          refNow,
        ],
      );
      recomputed += 1;
    }

    if (legIds === null) {
      await recomputeUserTrustScores(tx, legMedians);
      await cleanupExpiredAuthTokens(tx);
    }
  });

  return {
    recomputed_legs: recomputed,
    held_observations: heldTotal,
    fare_change_reports: reportsCreated,
  };
}
