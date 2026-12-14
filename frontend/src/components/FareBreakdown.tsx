"use client";

import { useTranslations } from "next-intl";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import type { Journey } from "@/lib/api";
import { formatFareRange, formatRupees } from "@/lib/format";

export function FareBreakdown({ journey }: { journey: Journey }) {
  const t = useTranslations("journey");
  const tCommon = useTranslations("common");
  const tResults = useTranslations("results");

  const range = formatFareRange(journey.fare.low, journey.fare.high);
  const totalReports = journey.legs.reduce((sum, leg) => sum + (leg.fare?.n_reports ?? 0), 0);

  return (
    <section className="space-y-3 rounded-3xl border border-border bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-ink">{t("fareBreakdown")}</h2>
        <ConfidenceBadge
          confidence={journey.fare.confidence}
          nReports={totalReports}
          showReportCount={journey.fare.confidence !== "official"}
        />
      </div>

      {journey.fare.true_cost !== null ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-2xl border border-border/60 bg-surface-muted/70 p-3.5">
            <p className="text-xs font-medium text-ink-muted">{t("ticketTotal")}</p>
            <p className="mt-0.5 text-lg font-extrabold text-ink">
              {formatRupees(journey.fare.ticket_total ?? 0)}
            </p>
          </div>
          <div className="rounded-2xl border border-blue-200 bg-[#eef5ff] p-3.5">
            <p className="text-xs font-medium text-ink-muted">{t("trueCost")}</p>
            <p className="mt-0.5 text-lg font-extrabold text-ink">
              {tCommon("approx", { amount: formatRupees(journey.fare.true_cost) })}
            </p>
            {range ? (
              <p className="text-xs text-ink-muted">
                {tCommon("range", { low: range.low, high: range.high })} · {tCommon("perPerson")}
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="text-sm text-ink-muted">{tResults("noFareData")}</p>
      )}

      <details className="rounded-lg bg-surface-muted px-3 py-2 text-xs text-ink-muted">
        <summary className="cursor-pointer font-semibold text-ink">
          {t("trueCost")}?
        </summary>
        <p className="mt-1.5 leading-relaxed">{t("trueCostTooltip")}</p>
      </details>
    </section>
  );
}
