import { useTranslations } from "@/i18n/I18nProvider";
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
    <section className="surface-card space-y-4 rounded-[24px] border border-stone-200/80 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#8a6536]">
            {t("fareBreakdown")}
          </p>
          <h2 className="text-base font-extrabold text-zinc-900">{t("fareBreakdown")}</h2>
        </div>
        <ConfidenceBadge
          confidence={journey.fare.confidence}
          nReports={totalReports}
          showReportCount={journey.fare.confidence !== "official"}
        />
      </div>

      {journey.fare.true_cost !== null ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-stone-200/80 bg-[#f6f3ee] p-4">
            <p className="text-xs font-semibold text-zinc-500">{t("ticketTotal")}</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-zinc-900">
              {formatRupees(journey.fare.ticket_total ?? 0)}
            </p>
          </div>
          <div className="rounded-2xl border border-[#d8c8b0] bg-gradient-to-br from-[#f5efe6] to-[#efe5d5] p-4">
            <p className="text-xs font-semibold text-[#8a6536]">{t("trueCost")}</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-zinc-900">
              {tCommon("approx", { amount: formatRupees(journey.fare.true_cost) })}
            </p>
            {range ? (
              <p className="mt-0.5 text-xs font-medium text-zinc-600">
                {tCommon("range", { low: range.low, high: range.high })} · {tCommon("perPerson")}
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="text-sm text-zinc-600">{tResults("noFareData")}</p>
      )}

      <details className="rounded-2xl border border-stone-200/70 bg-[#f6f3ee]/80 px-4 py-3 text-xs text-zinc-600">
        <summary className="cursor-pointer font-bold text-zinc-900">
          {t("trueCost")}?
        </summary>
        <p className="mt-2 leading-relaxed">{t("trueCostTooltip")}</p>
      </details>
    </section>
  );
}
