const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function formatRupees(amount: number): string {
  return inrFormatter.format(Math.round(amount));
}

export function formatFareRange(
  low: number | null,
  high: number | null,
): { low: string; high: string } | null {
  if (low === null || high === null) {
    return null;
  }
  return {
    low: formatRupees(low),
    high: formatRupees(high),
  };
}

export function divideForGroup(
  amount: number | null,
  basis: "per_person" | "per_vehicle",
  groupSize: 1 | 2 | 3 | 4,
): number | null {
  if (amount === null) {
    return null;
  }
  return basis === "per_vehicle" ? amount / groupSize : amount;
}

export function pickStopName(
  stop: { name: string; name_bn?: string | null },
  locale: string,
): string {
  if (locale === "bn" && stop.name_bn) {
    return stop.name_bn;
  }
  return stop.name;
}

export function formatRupeeRangeLabel(
  low: number | null | undefined,
  high: number | null | undefined,
): string | null {
  if (low === null || low === undefined || high === null || high === undefined) {
    return null;
  }
  const roundedLow = Math.round(low);
  const roundedHigh = Math.round(high);
  if (roundedLow === roundedHigh) {
    return formatRupees(roundedLow);
  }
  return `${formatRupees(roundedLow)} – ${formatRupees(roundedHigh)}`;
}

const CORRIDOR_IMAGE_MAP: Record<string, string> = {
  "howrah-to-esplanade": "/images/corridor-howrah-photo.jpg",
  "sealdah-to-sector-v": "/images/corridor-sectorv-photo.jpg",
  "ultadanga-to-airport": "/images/corridor-airport-photo.jpg",
  "sealdah-to-howrah": "/images/corridor-esplanade-photo.jpg",
  "dakshineswar-to-esplanade": "/images/kolkata-metro-warm.jpg",
  "howrah-to-sector-v": "/images/kolkata-metro-warm.jpg",
  "howrah-to-airport": "/images/corridor-airport-photo.jpg",
  "esplanade-to-kavi-subhash": "/images/kolkata-metro-warm.jpg",
  "esplanade-to-gariahat": "/images/kolkata-heritage-warm.jpg",
  "sealdah-to-barrackpore": "/images/kolkata-heritage-warm.jpg",
  "esplanade-to-joka": "/images/mode-city-bus.jpg",
  "sector-v-to-biswa-bangla-gate": "/images/corridor-sectorv-photo.jpg",
};

const CORRIDOR_IMAGE_POOL = [
  "/images/corridor-howrah-photo.jpg",
  "/images/corridor-sectorv-photo.jpg",
  "/images/corridor-airport-photo.jpg",
  "/images/corridor-esplanade-photo.jpg",
  "/images/kolkata-metro-warm.jpg",
  "/images/kolkata-heritage-warm.jpg",
];

export function pickCorridorImage(slug: string, index = 0): string {
  return CORRIDOR_IMAGE_MAP[slug] ?? CORRIDOR_IMAGE_POOL[index % CORRIDOR_IMAGE_POOL.length];
}
