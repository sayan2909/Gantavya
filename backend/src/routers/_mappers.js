export function formatIso(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

export function pickLocalizedHint(enVal, bnVal, lang) {
  if (lang === "bn") {
    return bnVal || enVal || null;
  }
  return enVal ?? null;
}

export function buildStopRef(row, { prefix = "", lang = "en" } = {}) {
  const idVal = row[`${prefix}id`];
  return {
    id: idVal !== null && idVal !== undefined ? String(idVal) : null,
    name: String(row[`${prefix}name`]),
    name_bn: row[`${prefix}name_bn`] ?? null,
    lat: Number(row[`${prefix}lat`]),
    lng: Number(row[`${prefix}lng`]),
    landmark_hint: pickLocalizedHint(
      row[`${prefix}landmark_hint`],
      row[`${prefix}landmark_hint_bn`],
      lang,
    ),
  };
}

export function buildLegFare(row) {
  const basis = row.fare_basis;
  const fareType = row.fare_type;
  const lastVerified = formatIso(row.last_verified_at);

  if (row.lf_confidence !== null && row.lf_confidence !== undefined) {
    return {
      median: row.lf_median !== null && row.lf_median !== undefined ? Number(row.lf_median) : null,
      low: row.lf_low !== null && row.lf_low !== undefined ? Number(row.lf_low) : null,
      high: row.lf_high !== null && row.lf_high !== undefined ? Number(row.lf_high) : null,
      basis,
      type: fareType,
      confidence: row.lf_confidence,
      n_reports: Number(row.lf_n_reports || 0),
      possible_change: Boolean(row.lf_possible_change || false),
      last_verified_at: lastVerified,
    };
  }

  if (
    (fareType === "fixed" || fareType === "tariff_card") &&
    row.official_fare !== null &&
    row.official_fare !== undefined
  ) {
    const official = Number(row.official_fare);
    return {
      median: official,
      low: official,
      high: official,
      basis,
      type: fareType,
      confidence: "official",
      n_reports: 0,
      possible_change: false,
      last_verified_at: lastVerified,
    };
  }

  if (
    row.seed_fare_low !== null &&
    row.seed_fare_low !== undefined &&
    row.seed_fare_high !== null &&
    row.seed_fare_high !== undefined
  ) {
    const low = Number(row.seed_fare_low);
    const high = Number(row.seed_fare_high);
    return {
      median: Math.round(((low + high) / 2.0) * 100) / 100,
      low,
      high,
      basis,
      type: fareType,
      confidence: "unverified",
      n_reports: 0,
      possible_change: false,
      last_verified_at: lastVerified,
    };
  }

  return null;
}

export function buildSchedule(row) {
  if (!row.ls_schedule_type) return null;
  return {
    schedule_type: String(row.ls_schedule_type),
    params: { ...(row.ls_params || {}) },
  };
}

export function buildFareObservationItem(row) {
  return {
    id: String(row.id),
    leg_id: String(row.leg_id),
    amount: Number(row.amount),
    fare_basis: row.fare_basis,
    vehicle_type: row.vehicle_type ?? null,
    time_band: row.time_band ?? null,
    traveled_at: formatIso(row.traveled_at) || "",
    source: String(row.source),
  };
}

export function localizeDirections(rawDirections, lang) {
  if (!Array.isArray(rawDirections)) return [];
  const out = [];
  for (const item of rawDirections) {
    if (item && typeof item === "object") {
      const text = lang === "bn" ? item.bn || item.en : item.en;
      if (text) out.push(String(text));
    } else if (typeof item === "string" && item) {
      out.push(item);
    }
  }
  return out;
}
