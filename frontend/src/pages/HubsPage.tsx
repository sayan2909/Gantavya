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
      <header className="page-enter relative overflow-hidden rounded-[28px] border border-white/80 bg-[#f6f3ee] p-6 shadow-[0_20px_54px_-24px_rgba(24,24,27,0.2)] sm:p-10">
        <img
          src="/images/kolkata-heritage-warm.jpg"
          alt=""
          width={1600}
          height={900}
          className="hero-ambient-zoom absolute inset-0 h-full w-full object-cover object-center"
        />
        <div aria-hidden="true" className="editorial-hero-scrim absolute inset-0" />
        <div className="relative z-10 space-y-2">
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-4xl">
            {t("title")}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-zinc-700 sm:text-base">
            {t("subtitle")}
          </p>
        </div>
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
          {hubs.map((hub, idx) => {
            const HUB_IMAGES = [
              "/images/corridor-howrah-photo.jpg",
              "/images/kolkata-metro-warm.jpg",
              "/images/corridor-sectorv-photo.jpg",
              "/images/corridor-airport-photo.jpg",
              "/images/kolkata-heritage-warm.jpg",
              "/images/kolkata-ferry-warm.jpg",
              "/images/corridor-esplanade-photo.jpg",
            ];
            const imgSrc = HUB_IMAGES[idx % HUB_IMAGES.length];
            return (
              <li key={hub.id}>
                <Link
                  to={`/stop/${encodeURIComponent(hub.id)}`}
                  className="editorial-card group flex h-full flex-col overflow-hidden rounded-[24px] border border-stone-200/80 bg-white shadow-sm"
                >
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-stone-200">
                    <img
                      src={imgSrc}
                      alt={pickStopName(hub, locale)}
                      width={640}
                      height={360}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-zinc-950/60 via-transparent to-transparent"
                    />
                    <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-zinc-800 backdrop-blur-sm">
                      {hub.type.replace(/_/g, " ")}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                    <div className="space-y-1.5">
                      <h2 className="font-bold tracking-tight text-zinc-900 group-hover:text-[#8a6536]">
                        {pickStopName(hub, locale)}
                      </h2>
                      {hub.landmark_hint ? (
                        <p className="line-clamp-2 text-xs leading-relaxed text-zinc-600">
                          {hub.landmark_hint}
                        </p>
                      ) : null}
                    </div>
                    <p className="inline-flex items-center gap-1 text-xs font-bold text-[#8a6536]">
                      <span>{t("outgoingCount", { count: hub.outgoing_leg_count })}</span>
                      <span aria-hidden="true">→</span>
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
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
                  className="group flex h-full items-center justify-between gap-3 rounded-[24px] border border-stone-200/80 bg-white/90 p-5 shadow-sm transition hover:-translate-y-0.5 hover:bg-white hover:shadow-md"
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
