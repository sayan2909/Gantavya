import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { GroupSizeStepper, type GroupSize } from "@/components/GroupSizeStepper";
import { JourneyCard } from "@/components/JourneyCard";
import { JourneyListSkeleton } from "@/components/LoadingUI";
import { PreferenceChips, type Preference } from "@/components/PreferenceChips";
import { useLocale, useTranslations } from "@/i18n/I18nProvider";
import { ApiClientError, searchJourneys, type SearchRequest } from "@/lib/api";

function parseCoords(params: URLSearchParams, prefix: "o" | "d") {
  const lat = Number(params.get(`${prefix}Lat`));
  const lng = Number(params.get(`${prefix}Lng`));
  if (
    params.has(`${prefix}Lat`) &&
    params.has(`${prefix}Lng`) &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    (lat !== 0 || lng !== 0)
  ) {
    return { lat, lng };
  }
  return null;
}

function parseEndpoint(params: URLSearchParams, prefix: "o" | "d") {
  const stopId = params.get(`${prefix}Stop`);
  if (stopId) return { stop_id: stopId };
  return parseCoords(params, prefix);
}

export function ResultsPage() {
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const locale = useLocale();
  const t = useTranslations("results");

  useEffect(() => {
    document.title = `${t("title")} · Gantavya`;
  }, [t]);

  const origin = parseEndpoint(params, "o");
  const destination = parseEndpoint(params, "d");
  const rawPref = params.get("pref");
  const preference: Preference =
    rawPref === "fastest" || rawPref === "comfortable" ? rawPref : "cheapest";
  const rawGroup = Number(params.get("group") || "1");
  const groupSize: GroupSize =
    rawGroup === 2 || rawGroup === 3 || rawGroup === 4 ? rawGroup : 1;
  const rawMaxTransfers = params.get("maxTransfers");
  const maxTransfers =
    rawMaxTransfers !== null && Number.isInteger(Number(rawMaxTransfers))
      ? Math.max(0, Math.min(6, Number(rawMaxTransfers)))
      : undefined;
  const rawAvoid = params.get("avoid");
  const avoidModes = rawAvoid
    ? rawAvoid
        .split(",")
        .map((m) => m.trim())
        .filter(Boolean)
    : undefined;

  const originName = params.get("oName") || "";
  const destName = params.get("dName") || "";
  const keyString = useMemo(() => params.toString(), [params]);

  const originCoords = parseCoords(params, "o");
  const destCoords = parseCoords(params, "d");

  const query = useQuery({
    queryKey: ["journey-search", keyString, locale],
    enabled: Boolean(origin && destination),
    retry: (failureCount, err) =>
      !(err instanceof ApiClientError && err.status === 404) && failureCount < 2,
    queryFn: async () => {
      const payload: SearchRequest = {
        origin: origin!,
        destination: destination!,
        preference,
        group_size: groupSize,
        ...(maxTransfers !== undefined ? { max_transfers: maxTransfers } : {}),
        ...(avoidModes && avoidModes.length > 0 ? { avoid_modes: avoidModes } : {}),
        lang: locale,
      };
      try {
        return await searchJourneys(payload);
      } catch (err) {
        if (
          err instanceof ApiClientError &&
          err.status === 404 &&
          originCoords &&
          destCoords &&
          ("stop_id" in origin! || "stop_id" in destination!)
        ) {
          return searchJourneys({
            ...payload,
            origin: originCoords,
            destination: destCoords,
          });
        }
        throw err;
      }
    },
    staleTime: 60 * 1000,
  });

  useEffect(() => {
    if (query.data) {
      queryClient.setQueryData(["search-snapshot", query.data.search_id], query.data);
    }
  }, [query.data, queryClient]);

  function updateParam(key: string, val: string) {
    const next = new URLSearchParams(params.toString());
    next.set(key, val);
    setParams(next, { replace: true });
  }

  return (
    <main className="mx-auto w-full px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      {!origin || !destination ? (
        <div className="surface-card rounded-[28px] border border-white/80 bg-[#f6f3ee] p-8 text-center">
          <p className="text-base text-zinc-600">{t("missingParams")}</p>
          <Link
            to="/search"
            className="tap-target mt-4 inline-flex items-center justify-center rounded-full bg-zinc-900 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-zinc-800"
          >
            {t("editSearch")}
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="page-enter relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-[28px] border border-white/80 bg-[#f6f3ee] p-6 shadow-[0_20px_54px_-24px_rgba(24,24,27,0.2)] sm:p-8">
            <img
              src="/images/kolkata-metro-warm.jpg"
              alt=""
              width={1600}
              height={900}
              className="hero-ambient-zoom absolute inset-0 h-full w-full object-cover object-center"
            />
            <div aria-hidden="true" className="editorial-hero-scrim absolute inset-0" />
            <div className="relative z-10 space-y-1">
              <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
                {t("title")}
              </h1>
              {originName && destName ? (
                <p className="text-sm font-medium text-zinc-700 sm:text-base">
                  {originName} <span className="font-bold text-[#8a6536]">→</span> {destName}
                </p>
              ) : null}
            </div>
            <Link
              to={`/search?${params.toString()}`}
              className="tap-target relative z-10 inline-flex items-center gap-2 rounded-full bg-zinc-900 px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-zinc-800"
            >
              <span>{t("editSearch")}</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
            <aside className="space-y-4 lg:sticky lg:top-20 lg:col-span-4 xl:col-span-3">
              <div className="surface-card space-y-5 rounded-[24px] border border-stone-200/80 bg-white/95 p-5">
                <PreferenceChips value={preference} onChange={(p) => updateParam("pref", p)} />
                <GroupSizeStepper
                  value={groupSize}
                  onChange={(g) => updateParam("group", String(g))}
                />
              </div>

              <div className="hidden overflow-hidden rounded-[24px] border border-white/80 bg-white shadow-sm lg:block">
                <div className="relative aspect-[16/10] w-full overflow-hidden">
                  <img
                    src="/images/kolkata-ferry-warm.jpg"
                    alt=""
                    width={640}
                    height={400}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-zinc-950/75 via-zinc-950/20 to-transparent"
                  />
                  <p className="absolute bottom-3 left-4 right-4 text-xs font-semibold leading-snug text-white">
                    {t("ticketVsTrue", { ticket: "₹10+", total: "₹25+" })}
                  </p>
                </div>
              </div>
            </aside>

            <div className="space-y-4 lg:col-span-8 xl:col-span-9">
              {query.isPending ? (
                <JourneyListSkeleton count={3} label={t("loading")} />
              ) : query.isError ? (
                <div className="space-y-3 rounded-2xl border border-red-300 bg-red-50 p-6 text-center">
                  <h2 className="text-base font-bold text-red-900">{t("errorTitle")}</h2>
                  <div className="flex flex-wrap justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => query.refetch()}
                      className="tap-target rounded-full bg-zinc-900 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-zinc-800"
                    >
                      {t("retry")}
                    </button>
                    <Link
                      to="/contribute"
                      className="tap-target inline-flex items-center rounded-full border border-border bg-surface px-5 py-2.5 text-sm font-semibold text-ink"
                    >
                      {t("addWhatYouKnow")}
                    </Link>
                  </div>
                </div>
              ) : query.data && query.data.journeys.length === 0 ? (
                <div className="surface-card space-y-3 rounded-[24px] border border-stone-200/80 bg-white p-8 text-center">
                  <h2 className="text-base font-bold text-zinc-900">{t("emptyTitle")}</h2>
                  <p className="text-sm text-zinc-600">{t("emptyBody")}</p>
                  <Link
                    to="/contribute"
                    className="tap-target inline-flex items-center justify-center rounded-full bg-zinc-900 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-zinc-800"
                  >
                    {t("addWhatYouKnow")}
                  </Link>
                </div>
              ) : query.data ? (
                <div className="space-y-4">
                  {query.data.notice ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                      <span>{query.data.notice}</span>
                      <Link to="/contribute" className="font-bold underline">
                        {t("addWhatYouKnow")}
                      </Link>
                    </div>
                  ) : null}

                  {query.data.journeys.map((journey) => (
                    <JourneyCard
                      key={journey.id}
                      journey={journey}
                      searchId={query.data.search_id}
                      groupSize={groupSize}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
