import { Link } from "react-router-dom";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { TierBadge } from "@/components/TierBadge";
import { useTranslations } from "@/i18n/I18nProvider";
import type { Journey } from "@/lib/api";
import { formatFareRange, formatRupees } from "@/lib/format";

interface JourneyCardProps {
  journey: Journey;
  searchId: string;
  groupSize: 1 | 2 | 3 | 4;
}

const LABEL_MAP = {
  Cheapest: { key: "labelCheapest" as const, cls: "bg-[#facc15] text-slate-950 border-amber-400" },
  Fastest: { key: "labelFastest" as const, cls: "bg-blue-100 text-[#0d3b8c] border-blue-300" },
  "Best overall": {
    key: "labelBestOverall" as const,
    cls: "bg-emerald-100 text-emerald-900 border-emerald-300",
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
    <article className="surface-card overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 transition duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-lg">
      <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        {/* Left: Badges, leg chain, duration & notices */}
        <div className="min-w-0 flex-1 space-y-3.5">
          <div className="flex flex-wrap items-center gap-2">
            {labelInfo ? (
              <span
                className={`rounded-full border px-3 py-0.5 text-xs font-extrabold ${labelInfo.cls}`}
              >
                {tResults(labelInfo.key)}
              </span>
            ) : null}
            <TierBadge tier={journey.tier} />
            <ConfidenceBadge
              confidence={journey.fare.confidence}
              nReports={totalReports}
              showReportCount={journey.fare.confidence !== "official"}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-ink">
            {journey.legs.map((leg, idx) => (
              <span key={`${leg.leg_id ?? leg.mode}-${idx}`} className="inline-flex items-center gap-1.5">
                {idx > 0 ? <span aria-hidden="true" className="text-ink-muted">→</span> : null}
                <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-semibold text-ink">
                  {tModes.has(leg.mode) ? tModes(leg.mode as never) : leg.mode}
                </span>
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-ink-muted">
            <span className="text-sm font-extrabold text-ink">
              {tCommon("minutes", { count: journey.total_minutes })}
            </span>
            <span>
              {tCommon("transfers", { count: journey.transfers })} ·{" "}
              {tCommon("reliability", { percent: reliabilityPct })}
            </span>
            {journey.wait_minutes > 0 ? (
              <span>{tCommon("waitMinutes", { count: journey.wait_minutes })}</span>
            ) : null}
          </div>

          {hasPerVehicle && groupSize > 1 ? (
            <p className="text-xs text-ink-muted">
              {tResults("perVehicleNote", { count: groupSize })}
            </p>
          ) : null}

          {journey.notice ? (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950">
              {journey.notice}
            </p>
          ) : null}
        </div>

        {/* Right: Fare highlight + CTA button */}
        <div className="flex flex-col justify-between gap-3 border-t border-slate-100 pt-4 md:min-w-[230px] md:items-end md:border-l md:border-t-0 md:pl-6 md:pt-0 md:text-right">
          <div>
            {journey.fare.true_cost !== null ? (
              <>
                <p className="text-2xl font-extrabold tabular-nums text-[#0b234d]">
                  {tCommon("approx", { amount: formatRupees(journey.fare.true_cost) })}
                </p>
                <p className="text-xs font-medium text-ink-muted">
                  {tCommon("perPerson")}
                  {range ? ` · ${tCommon("range", { low: range.low, high: range.high })}` : ""}
                </p>
                {journey.fare.ticket_total !== null &&
                journey.fare.ticket_total > 0 &&
                journey.fare.ticket_total !== journey.fare.true_cost ? (
                  <p className="mt-1 text-xs font-medium text-ink-muted">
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

          <Link
            to={detailHref}
            className="tap-target inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1a65eb] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#1554c7] md:w-auto"
          >
            <span>{tResults("viewGuide")}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </article>
  );
}
