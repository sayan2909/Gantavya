"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { TierBadge } from "@/components/TierBadge";
import type { Journey } from "@/lib/api";
import { formatFareRange, formatRupees } from "@/lib/format";

interface JourneyCardProps {
  journey: Journey;
  searchId: string;
  groupSize: 1 | 2 | 3 | 4;
}

const LABEL_MAP = {
  Cheapest: { key: "labelCheapest" as const, cls: "bg-emerald-100 text-emerald-900 border-emerald-700" },
  Fastest: { key: "labelFastest" as const, cls: "bg-blue-100 text-blue-900 border-blue-700" },
  "Best overall": {
    key: "labelBestOverall" as const,
    cls: "bg-amber-100 text-amber-950 border-amber-700",
  },
};

export function JourneyCard({ journey, searchId, groupSize }: JourneyCardProps) {
  const tCommon = useTranslations("common");
  const tResults = useTranslations("results");
  const tModes = useTranslations("modes");

  const range = formatFareRange(journey.fare.low, journey.fare.high);
  const totalReports = journey.legs.reduce((sum, leg) => sum + (leg.fare?.n_reports ?? 0), 0);
  const hasPerVehicle = journey.legs.some((leg) => leg.fare?.basis === "per_vehicle");
  const labelInfo = journey.label ? LABEL_MAP[journey.label] : null;
  const reliabilityPct = Math.round(journey.reliability * 100);
  const detailHref = `/journey?search_id=${encodeURIComponent(searchId)}&journey_id=${encodeURIComponent(
    journey.id,
  )}&group=${groupSize}`;

  return (
    <article className="surface-card space-y-4 rounded-3xl border border-slate-200/90 bg-surface p-5 transition duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {labelInfo ? (
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${labelInfo.cls}`}
            >
              {tResults(labelInfo.key)}
            </span>
          ) : null}
          <TierBadge tier={journey.tier} />
        </div>
        <ConfidenceBadge
          confidence={journey.fare.confidence}
          nReports={totalReports}
          showReportCount={journey.fare.confidence !== "official"}
        />
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          {journey.fare.true_cost !== null ? (
            <>
              <p className="text-xl font-bold text-ink">
                {tCommon("approx", { amount: formatRupees(journey.fare.true_cost) })}
                <span className="ml-1.5 text-sm font-normal text-ink-muted">
                  {tCommon("perPerson")}
                </span>
              </p>
              {range ? (
                <p className="text-xs text-ink-muted">
                  {tCommon("range", { low: range.low, high: range.high })}
                </p>
              ) : null}
              {journey.fare.ticket_total !== null &&
              journey.fare.ticket_total > 0 &&
              journey.fare.ticket_total !== journey.fare.true_cost ? (
                <p className="mt-0.5 text-xs font-medium text-ink-muted">
                  {tResults("ticketVsTrue", {
                    ticket: formatRupees(journey.fare.ticket_total),
                    total: formatRupees(journey.fare.true_cost),
                  })}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-base font-semibold text-ink-muted">{tResults("noFareData")}</p>
          )}
        </div>

        <div className="text-right">
          <p className="text-lg font-bold text-ink">
            {tCommon("minutes", { count: journey.total_minutes })}
          </p>
          <p className="text-xs text-ink-muted">
            {tCommon("transfers", { count: journey.transfers })} ·{" "}
            {tCommon("reliability", { percent: reliabilityPct })}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-ink">
        {journey.legs.map((leg, idx) => (
          <span key={`${leg.leg_id ?? leg.mode}-${idx}`} className="inline-flex items-center gap-1.5">
            {idx > 0 ? <span aria-hidden="true" className="text-ink-muted">→</span> : null}
            <span className="rounded-full border border-border bg-surface-muted/70 px-3 py-1 font-semibold">
              {tModes.has(leg.mode) ? tModes(leg.mode as never) : leg.mode}
            </span>
          </span>
        ))}
        {journey.wait_minutes > 0 ? (
          <span className="ml-auto text-ink-muted">
            {tCommon("waitMinutes", { count: journey.wait_minutes })}
          </span>
        ) : null}
      </div>

      {hasPerVehicle && groupSize > 1 ? (
        <p className="text-xs text-ink-muted">
          {tResults("perVehicleNote", { count: groupSize })}
        </p>
      ) : null}

      {journey.notice ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950">
          {journey.notice}
        </p>
      ) : null}

      <Link
        href={detailHref}
        className="tap-target inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover"
      >
        <span>{tResults("viewGuide")}</span>
        <span aria-hidden="true">→</span>
      </Link>
    </article>
  );
}
