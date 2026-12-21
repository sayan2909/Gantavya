import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { GroupSizeStepper, type GroupSize } from "@/components/GroupSizeStepper";
import { JourneyCard } from "@/components/JourneyCard";
import { PreferenceChips, type Preference } from "@/components/PreferenceChips";
import { useLocale, useTranslations } from "@/i18n/I18nProvider";
import { searchJourneys, type SearchRequest } from "@/lib/api";

function parseEndpoint(params: URLSearchParams, prefix: "o" | "d") {
  const stopId = params.get(`${prefix}Stop`);
  if (stopId) return { stop_id: stopId };
  const lat = Number(params.get(`${prefix}Lat`));
  const lng = Number(params.get(`${prefix}Lng`));
  if (Number.isFinite(lat) && Number.isFinite(lng) && params.has(`${prefix}Lat`)) {
    return { lat, lng };
  }
  return null;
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

  const originName = params.get("oName") || "";
  const destName = params.get("dName") || "";
  const keyString = useMemo(() => params.toString(), [params]);

  const query = useQuery({
    queryKey: ["journey-search", keyString, locale],
    enabled: Boolean(origin && destination),
    queryFn: () => {
      const payload: SearchRequest = {
        origin: origin!,
        destination: destination!,
        preference,
        group_size: groupSize,
        lang: locale,
      };
      return searchJourneys(payload);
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
        <div className="surface-card rounded-3xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-base text-ink-muted">{t("missingParams")}</p>
          <Link
            to="/"
            className="tap-target mt-4 inline-flex items-center justify-center rounded-full bg-[#1a65eb] px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#1554c7]"
          >
            {t("editSearch")}
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-gradient-to-r from-[#061838] via-[#0d2f6b] to-[#134291] p-6 text-white shadow-lg sm:p-7">
            <div className="space-y-1">
              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {t("title")}
              </h1>
              {originName && destName ? (
                <p className="text-sm font-medium text-blue-100 sm:text-base">
                  {originName} <span className="text-[#facc15]">→</span> {destName}
                </p>
              ) : null}
            </div>
            <Link
              to="/"
              className="tap-target inline-flex items-center gap-2 rounded-full bg-[#facc15] px-5 py-2.5 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-[#eab308]"
            >
              <span>{t("editSearch")}</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
            <aside className="surface-card space-y-5 rounded-2xl border border-slate-200/90 bg-white p-5 lg:sticky lg:top-20 lg:col-span-4 xl:col-span-3">
              <PreferenceChips value={preference} onChange={(p) => updateParam("pref", p)} />
              <GroupSizeStepper
                value={groupSize}
                onChange={(g) => updateParam("group", String(g))}
              />
            </aside>

            <div className="space-y-4 lg:col-span-8 xl:col-span-9">
              {query.isPending ? (
                <div aria-busy="true" className="space-y-3">
                  <p className="text-sm font-medium text-ink-muted">{t("loading")}</p>
                  {[1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white"
                    />
                  ))}
                </div>
              ) : query.isError ? (
                <div className="space-y-3 rounded-2xl border border-red-300 bg-red-50 p-6 text-center">
                  <h2 className="text-base font-bold text-red-900">{t("errorTitle")}</h2>
                  <div className="flex flex-wrap justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => query.refetch()}
                      className="tap-target rounded-full bg-[#1a65eb] px-5 py-2.5 text-sm font-bold text-white"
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
                <div className="surface-card space-y-3 rounded-2xl border border-slate-200 bg-white p-8 text-center">
                  <h2 className="text-base font-bold text-ink">{t("emptyTitle")}</h2>
                  <p className="text-sm text-ink-muted">{t("emptyBody")}</p>
                  <Link
                    to="/contribute"
                    className="tap-target inline-flex items-center justify-center rounded-full bg-[#1a65eb] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#1554c7]"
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
