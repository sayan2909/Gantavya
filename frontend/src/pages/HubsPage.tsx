import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useLocale, useTranslations } from "@/i18n/I18nProvider";
import { getHubs, getRoutePages } from "@/lib/api";
import { pickStopName } from "@/lib/format";

export function HubsPage() {
  const locale = useLocale();
  const t = useTranslations("hubsPage");

  useEffect(() => {
    document.title = "Transport Hubs · Gantavya";
  }, []);

  const hubsQuery = useQuery({
    queryKey: ["hubs", locale],
    queryFn: () => getHubs(locale),
    staleTime: 5 * 60 * 1000,
  });

  const routesQuery = useQuery({
    queryKey: ["route-pages"],
    queryFn: () => getRoutePages(),
    staleTime: 5 * 60 * 1000,
  });

  const hubs = hubsQuery.data?.hubs ?? [];
  const routePages = routesQuery.data?.route_pages ?? [];

  return (
    <main className="mx-auto w-full space-y-8 px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      <header className="space-y-2 rounded-3xl bg-gradient-to-r from-[#061838] via-[#0d2f6b] to-[#134291] p-6 text-white shadow-lg sm:p-8">
        <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          {t("title")}
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-blue-100/90 sm:text-base">
          {t("subtitle")}
        </p>
      </header>

      {hubsQuery.isPending ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-36 animate-pulse rounded-3xl bg-surface-muted" />
          ))}
        </div>
      ) : hubs.length === 0 ? (
        <p className="rounded-3xl border border-border bg-surface p-6 text-sm text-ink-muted shadow-sm">
          {t("empty")}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {hubs.map((hub) => (
            <li key={hub.id}>
              <Link
                to={`/stop/${encodeURIComponent(hub.id)}`}
                className="group flex h-full flex-col justify-between gap-3 rounded-3xl border border-border bg-surface p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-bold tracking-tight text-ink group-hover:text-highlight">
                      {pickStopName(hub, locale)}
                    </h2>
                    <span className="shrink-0 rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                      {hub.type.replace(/_/g, " ")}
                    </span>
                  </div>
                  {hub.landmark_hint ? (
                    <p className="text-xs leading-relaxed text-ink-muted">{hub.landmark_hint}</p>
                  ) : null}
                </div>
                <p className="inline-flex items-center gap-1 text-xs font-bold text-highlight">
                  <span>{t("outgoingCount", { count: hub.outgoing_leg_count })}</span>
                  <span aria-hidden="true">→</span>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {routePages.length > 0 ? (
        <section className="space-y-4">
          <h2 className="text-xl font-extrabold tracking-tight text-ink">
            {t("curatedRoutes")}
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {routePages.map((rp) => (
              <li key={rp.slug}>
                <Link
                  to={`/route/${encodeURIComponent(rp.slug)}`}
                  className="group flex h-full items-center justify-between gap-3 rounded-2xl border border-border bg-[#f3f6fb] p-4 transition hover:-translate-y-0.5 hover:bg-[#e9eff8] hover:shadow-sm"
                >
                  <div>
                    <p className="font-bold text-ink">
                      {locale === "bn" && rp.title_bn ? rp.title_bn : rp.title}
                    </p>
                    {rp.intro ? (
                      <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                        {locale === "bn" && rp.intro_bn ? rp.intro_bn : rp.intro}
                      </p>
                    ) : null}
                  </div>
                  <span
                    aria-hidden="true"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-xs font-bold text-ink transition group-hover:border-brand group-hover:bg-brand group-hover:text-brand-ink"
                  >
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
