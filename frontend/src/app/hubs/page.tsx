import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { getHubs, getRoutePages } from "@/lib/api";
import { pickStopName } from "@/lib/format";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Transport Hubs · Raasta",
  description:
    "Guides for Howrah, Sealdah, Kolkata Airport, and major transport interchanges.",
  openGraph: {
    title: "Transport Hubs · Raasta",
    description:
      "Guides for Howrah, Sealdah, Kolkata Airport, and major transport interchanges.",
    type: "website",
  },
};

export default async function HubsPage() {
  const locale = (await getLocale()) as "en" | "bn";
  const t = await getTranslations("hubsPage");

  const [hubsData, routesData] = await Promise.all([
    getHubs(locale, 3600).catch(() => ({ hubs: [] })),
    getRoutePages(3600).catch(() => ({ route_pages: [] })),
  ]);

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-ink">{t("title")}</h1>
        <p className="text-sm text-ink-muted">{t("subtitle")}</p>
      </header>

      {hubsData.hubs.length === 0 ? (
        <p className="rounded-2xl border border-border bg-surface p-5 text-sm text-ink-muted">
          {t("empty")}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {hubsData.hubs.map((hub) => (
            <li key={hub.id}>
              <Link
                href={`/stop/${encodeURIComponent(hub.id)}`}
                className="block space-y-1.5 rounded-2xl border border-border bg-surface p-4 shadow-sm transition hover:border-brand"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-bold text-ink">{pickStopName(hub, locale)}</h2>
                  <span className="rounded bg-surface-muted px-2 py-0.5 text-xs font-medium text-ink-muted">
                    {hub.type.replace(/_/g, " ")}
                  </span>
                </div>
                {hub.landmark_hint ? (
                  <p className="text-xs text-ink-muted">{hub.landmark_hint}</p>
                ) : null}
                <p className="text-xs font-semibold text-brand">
                  {t("outgoingCount", { count: hub.outgoing_leg_count })}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {routesData.route_pages.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-ink">{t("curatedRoutes")}</h2>
          <ul className="space-y-2">
            {routesData.route_pages.map((rp) => (
              <li key={rp.slug}>
                <Link
                  href={`/route/${encodeURIComponent(rp.slug)}`}
                  className="block rounded-xl border border-border bg-surface p-3.5 hover:border-brand"
                >
                  <p className="font-semibold text-ink">
                    {locale === "bn" && rp.title_bn ? rp.title_bn : rp.title}
                  </p>
                  {rp.intro ? (
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {locale === "bn" && rp.intro_bn ? rp.intro_bn : rp.intro}
                    </p>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
