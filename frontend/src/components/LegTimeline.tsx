import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { useLocale, useTranslations } from "@/i18n/I18nProvider";
import type { JourneyLeg } from "@/lib/api";
import { divideForGroup, formatFareRange, formatRupees, pickStopName } from "@/lib/format";
import { getDataSaverMode } from "@/lib/offline";

interface LegTimelineProps {
  legs: JourneyLeg[];
  groupSize: 1 | 2 | 3 | 4;
}

export function LegTimeline({ legs, groupSize }: LegTimelineProps) {
  const locale = useLocale();
  const t = useTranslations("journey");
  const tCommon = useTranslations("common");
  const tModes = useTranslations("modes");
  const [dataSaver, setDataSaver] = useState(false);

  useEffect(() => {
    setDataSaver(getDataSaverMode());
    const handler = () => setDataSaver(getDataSaverMode());
    window.addEventListener("gantavya-data-saver-change", handler);
    return () => window.removeEventListener("gantavya-data-saver-change", handler);
  }, []);

  return (
    <ol className="space-y-3">
      {legs.map((leg, idx) => {
        const fare = leg.fare;
        const range = fare ? formatFareRange(fare.low, fare.high) : null;
        const perPersonMed =
          fare && fare.median !== null
            ? divideForGroup(fare.median, fare.basis, groupSize)
            : null;

        return (
          <li
            key={`${leg.leg_id ?? leg.mode}-${idx}`}
            className="space-y-3 rounded-3xl border border-border bg-surface p-5 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-brand text-xs font-bold text-brand-ink">
                  {idx + 1}
                </span>
                <span className="rounded-full border border-border bg-surface-muted/70 px-3 py-1 text-xs font-bold text-ink">
                  {tModes.has(leg.mode) ? tModes(leg.mode as never) : leg.mode}
                </span>
                <span className="text-sm font-semibold text-ink-muted">
                  {tCommon("minutes", { count: leg.minutes })}
                  {leg.wait_minutes > 0
                    ? ` · ${tCommon("waitMinutes", { count: leg.wait_minutes })}`
                    : ""}
                </span>
              </div>

              {fare ? (
                <ConfidenceBadge
                  confidence={fare.confidence}
                  nReports={fare.n_reports}
                  showReportCount={fare.confidence !== "official"}
                />
              ) : null}
            </div>

            <div className="space-y-1 text-sm">
              <p className="font-semibold text-ink">
                {pickStopName(leg.from, locale)} → {pickStopName(leg.to, locale)}
              </p>
              {leg.from.landmark_hint ? (
                <p className="text-xs text-ink-muted">{leg.from.landmark_hint}</p>
              ) : null}
              {leg.schedule_note ? (
                <p className="text-xs font-medium text-ink-muted">{leg.schedule_note}</p>
              ) : null}
            </div>

            {fare && fare.median !== null ? (
              <div className="rounded-xl bg-surface-muted px-3 py-2 text-sm">
                <p className="font-bold text-ink">
                  {tCommon("approx", { amount: formatRupees(fare.median) })}{" "}
                  <span className="font-normal text-ink-muted">
                    {fare.basis === "per_vehicle" ? tCommon("perVehicle") : tCommon("perPerson")}
                  </span>
                </p>
                {range ? (
                  <p className="text-xs text-ink-muted">
                    {tCommon("range", { low: range.low, high: range.high })}
                  </p>
                ) : null}
                {fare.basis === "per_vehicle" && perPersonMed !== null ? (
                  <p className="mt-0.5 text-xs font-semibold text-brand">
                    {tCommon("perPersonAtGroup", {
                      amount: formatRupees(perPersonMed),
                      count: groupSize,
                    })}
                  </p>
                ) : null}
              </div>
            ) : null}

            {leg.directions.length > 0 ? (
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  {t("directions")}
                </p>
                <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
                  {leg.directions.map((step, stepIdx) => (
                    <li key={stepIdx}>{step}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {!dataSaver && leg.photo_url ? (
              <div className="overflow-hidden rounded-xl border border-border">
                <img
                  src={leg.photo_url}
                  alt={pickStopName(leg.from, locale)}
                  width={640}
                  height={360}
                  loading="lazy"
                  className="h-44 w-full object-cover"
                />
              </div>
            ) : null}

            {leg.from.id ? (
              <div>
                <Link
                  to={`/stop/${encodeURIComponent(leg.from.id)}`}
                  className="inline-flex min-h-[36px] items-center text-xs font-semibold text-highlight underline"
                >
                  {t("stopDetailsLink")}: {pickStopName(leg.from, locale)}
                </Link>
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
