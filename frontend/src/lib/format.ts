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
