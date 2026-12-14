import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { TierBadge } from "@/components/TierBadge";
import { getRoutePageDetail } from "@/lib/api";
import { formatFareRange, formatRupees } from "@/lib/format";

export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const locale = (await getLocale()) as "en" | "bn";
  try {
    const data = await getRoutePageDetail(params.slug, locale, 3600);
    const title =
      locale === "bn" && data.route_page.title_bn
        ? data.route_page.title_bn
        : data.route_page.title;
    const description =
      (locale === "bn" && data.route_page.intro_bn
        ? data.route_page.intro_bn
        : data.route_page.intro) ||
      `${data.route_page.from_name} to ${data.route_page.to_name} local transport guide.`;
    return {
      title: `${title} · Raasta`,
      description,
      openGraph: {
        title: `${title} · Raasta`,
        description,
        type: "article",
      },
    };
  } catch {
    return {
      title: "Route Guide · Raasta",
      description: "Curated corridor routes and local fare estimates on Raasta.",
    };
  }
}

export default async function RouteSlugPage({
  params,
}: {
  params: { slug: string };
}) {
  const locale = (await getLocale()) as "en" | "bn";
  const t = await getTranslations("routePage");
  const tCommon = await getTranslations("common");
  const tModes = await getTranslations("modes");

  let data;
  try {
    data = await getRoutePageDetail(params.slug, locale, 3600);
  } catch {
    notFound();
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
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-5">
      <header className="space-y-2 rounded-2xl border border-border bg-surface p-4 shadow-sm">
        <h1 className="text-2xl font-bold text-ink">{title}</h1>
        <p className="text-sm font-medium text-ink-muted">
          {t("corridor", { from: fromName, to: toName })}
        </p>
        {intro ? <p className="text-sm text-ink">{intro}</p> : null}
        <div className="pt-1">
          <Link
            href={interactiveHref}
            className="tap-target inline-flex items-center rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-brand-ink"
          >
            {t("openInteractive")}
          </Link>
        </div>
      </header>

      {notice ? (
        <p className="rounded-xl border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {notice}
        </p>
      ) : null}

      {journeys.length === 0 ? (
        <p className="rounded-2xl border border-border bg-surface p-5 text-sm text-ink-muted">
          {t("noJourneys")}
        </p>
      ) : (
        <ul className="space-y-3">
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
                className="space-y-2.5 rounded-2xl border border-border bg-surface p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TierBadge tier={journey.tier} />
                    {journey.label ? (
                      <span className="rounded bg-surface-muted px-2 py-0.5 text-xs font-bold text-ink">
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
                      <span className="rounded bg-surface-muted px-2 py-0.5">
                        {tModes.has(leg.mode) ? tModes(leg.mode as never) : leg.mode}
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
