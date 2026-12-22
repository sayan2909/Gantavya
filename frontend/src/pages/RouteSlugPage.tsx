import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { DetailPageSkeleton } from "@/components/LoadingUI";
import { TierBadge } from "@/components/TierBadge";
import { useLocale, useTranslations } from "@/i18n/I18nProvider";
import { getRoutePageDetail } from "@/lib/api";
import { formatFareRange, formatRupees } from "@/lib/format";

export function RouteSlugPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const locale = useLocale();
  const t = useTranslations("routePage");
  const tCommon = useTranslations("common");
  const tModes = useTranslations("modes");

  const query = useQuery({
    queryKey: ["route-page", slug, locale],
    enabled: Boolean(slug),
    queryFn: () => getRoutePageDetail(slug, locale),
  });

  const data = query.data;

  useEffect(() => {
    if (!data) {
      document.title = "Route Guide · Gantavya";
      return;
    }
    const title =
      locale === "bn" && data.route_page.title_bn
        ? data.route_page.title_bn
        : data.route_page.title;
    document.title = `${title} · Gantavya`;
  }, [data, locale]);

  if (query.isPending) {
    return (
      <main className="mx-auto w-full px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
        <DetailPageSkeleton />
      </main>
    );
  }

  if (query.isError || !data) {
    return (
      <main className="mx-auto w-full px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
        <div className="rounded-3xl border border-border bg-surface p-8 text-center shadow-sm">
          <p className="text-sm text-ink-muted">{t("noJourneys")}</p>
          <Link
            to="/hubs"
            className="tap-target mt-4 inline-flex items-center rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-brand-ink"
          >
            {t("openInteractive")}
          </Link>
        </div>
      </main>
    );
  }

  const { route_page: rp, journeys, notice } = data;
  const title = locale === "bn" && rp.title_bn ? rp.title_bn : rp.title;
  const intro = locale === "bn" && rp.intro_bn ? rp.intro_bn : rp.intro;
  const fromName = locale === "bn" && rp.from_name_bn ? rp.from_name_bn : rp.from_name;
  const toName = locale === "bn" && rp.to_name_bn ? rp.to_name_bn : rp.to_name;

  const interactiveHref = `/results?oStop=${encodeURIComponent(rp.from_stop)}&oName=${encodeURIComponent(
    fromName,
  )}&dStop=${encodeURIComponent(rp.to_stop)}&dName=${encodeURIComponent(
    toName,
  )}&pref=cheapest&group=1`;

  return (
    <main className="mx-auto w-full space-y-6 px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      <header className="page-enter relative overflow-hidden rounded-[28px] border border-white/80 bg-[#f6f3ee] p-6 shadow-[0_20px_54px_-24px_rgba(24,24,27,0.2)] sm:p-10">
        <img
          src={
            slug.includes("airport")
              ? "/images/corridor-airport-photo.jpg"
              : slug.includes("sector")
                ? "/images/corridor-sectorv-photo.jpg"
                : slug.includes("howrah")
                  ? "/images/corridor-howrah-photo.jpg"
                  : "/images/kolkata-metro-warm.jpg"
          }
          alt=""
          width={1600}
          height={900}
          className="hero-ambient-zoom absolute inset-0 h-full w-full object-cover object-center"
        />
        <div aria-hidden="true" className="editorial-hero-scrim absolute inset-0" />
        <div className="relative z-10 space-y-3">
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-4xl">
            {title}
          </h1>
          <p className="text-sm font-semibold text-[#8a6536]">
            {t("corridor", { from: fromName, to: toName })}
          </p>
          {intro ? <p className="max-w-2xl text-sm leading-relaxed text-zinc-700">{intro}</p> : null}
          <div className="pt-1">
            <Link
              to={interactiveHref}
              className="tap-target inline-flex items-center gap-2 rounded-full bg-zinc-900 px-5 py-2.5 text-xs font-bold text-white shadow-md transition hover:bg-zinc-800"
            >
              <span>{t("openInteractive")}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </header>

      {notice ? (
        <p className="rounded-2xl border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {notice}
        </p>
      ) : null}

      {journeys.length === 0 ? (
        <p className="rounded-3xl border border-border bg-surface p-6 text-sm text-ink-muted shadow-sm">
          {t("noJourneys")}
        </p>
      ) : (
        <ul className="space-y-4">
          {journeys.map((journey) => {
            const range = formatFareRange(journey.fare.low, journey.fare.high);
            const totalReports = journey.legs.reduce(
              (sum, leg) => sum + (leg.fare?.n_reports ?? 0),
              0,
            );
            const verifiedTimestamps = journey.legs
              .map((l) => l.fare?.last_verified_at)
              .filter((v): v is string => Boolean(v))
              .sort()
              .reverse();
            const lastVerified = verifiedTimestamps[0]
              ? new Date(verifiedTimestamps[0]).toLocaleDateString(
                  locale === "bn" ? "bn-IN" : "en-IN",
                )
              : null;

            return (
              <li
                key={journey.id}
                className="space-y-3 rounded-3xl border border-border bg-surface p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TierBadge tier={journey.tier} />
                    {journey.label ? (
                      <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-bold text-ink">
                        {journey.label}
                      </span>
                    ) : null}
                  </div>
                  <ConfidenceBadge
                    confidence={journey.fare.confidence}
                    nReports={totalReports}
                    showReportCount={journey.fare.confidence !== "official"}
                  />
                </div>

                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  {journey.fare.true_cost !== null ? (
                    <p className="text-lg font-bold text-ink">
                      {tCommon("approx", { amount: formatRupees(journey.fare.true_cost) })}{" "}
                      {range ? (
                        <span className="text-xs font-normal text-ink-muted">
                          ({tCommon("range", { low: range.low, high: range.high })})
                        </span>
                      ) : null}
                    </p>
                  ) : null}
                  <p className="text-sm font-semibold text-ink-muted">
                    {tCommon("minutes", { count: journey.total_minutes })} ·{" "}
                    {tCommon("transfers", { count: journey.transfers })}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-ink">
                  {journey.legs.map((leg, idx) => (
                    <span key={`${leg.mode}-${idx}`} className="inline-flex items-center gap-1.5">
                      {idx > 0 ? <span aria-hidden="true">→</span> : null}
                      <span className="rounded-full border border-border bg-surface-muted/70 px-3 py-1 font-semibold">
                        {tModes.has(leg.mode) ? tModes(leg.mode) : leg.mode}
                      </span>
                    </span>
                  ))}
                </div>

                {lastVerified ? (
                  <p className="text-xs text-ink-muted">
                    {t("lastVerified", { date: lastVerified })}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
