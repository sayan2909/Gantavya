"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Suspense, useEffect, useMemo } from "react";
import { GroupSizeStepper, type GroupSize } from "@/components/GroupSizeStepper";
import { JourneyCard } from "@/components/JourneyCard";
import { PreferenceChips, type Preference } from "@/components/PreferenceChips";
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

function ResultsContent() {
  const params = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const locale = useLocale() as "en" | "bn";
  const t = useTranslations("results");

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
    router.replace(`/results?${next.toString()}`);
  }

  if (!origin || !destination) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-6 text-center">
        <p className="text-base text-ink-muted">{t("missingParams")}</p>
        <Link
          href="/"
          className="tap-target mt-4 inline-flex items-center justify-center rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-ink"
        >
          {t("editSearch")}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-ink">{t("title")}</h1>
          {originName && destName ? (
            <p className="text-sm text-ink-muted">
              {originName} → {destName}
            </p>
          ) : null}
        </div>
        <Link
          href="/"
          className="tap-target inline-flex items-center rounded-xl border border-border bg-surface px-3 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
        >
          {t("editSearch")}
        </Link>
      </div>

      <div className="space-y-3 rounded-2xl border border-border bg-surface p-3.5">
        <PreferenceChips value={preference} onChange={(p) => updateParam("pref", p)} />
        <GroupSizeStepper value={groupSize} onChange={(g) => updateParam("group", String(g))} />
      </div>

      {query.isPending ? (
        <div aria-busy="true" className="space-y-3">
          <p className="text-sm font-medium text-ink-muted">{t("loading")}</p>
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-44 animate-pulse rounded-2xl border border-border bg-surface-muted"
            />
          ))}
        </div>
      ) : query.isError ? (
        <div className="space-y-3 rounded-2xl border border-red-300 bg-red-50 p-5 text-center">
          <h2 className="text-base font-bold text-red-900">{t("errorTitle")}</h2>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => query.refetch()}
              className="tap-target rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-ink"
            >
              {t("retry")}
            </button>
            <Link
              href="/contribute"
              className="tap-target inline-flex items-center rounded-xl border border-border bg-surface px-4 py-2 text-sm font-semibold text-ink"
            >
              {t("addWhatYouKnow")}
            </Link>
          </div>
        </div>
      ) : query.data && query.data.journeys.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-border bg-surface p-6 text-center">
          <h2 className="text-base font-bold text-ink">{t("emptyTitle")}</h2>
          <p className="text-sm text-ink-muted">{t("emptyBody")}</p>
          <Link
            href="/contribute"
            className="tap-target inline-flex items-center justify-center rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-ink"
          >
            {t("addWhatYouKnow")}
          </Link>
        </div>
      ) : query.data ? (
        <div className="space-y-3">
          {query.data.notice ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <span>{query.data.notice}</span>
              <Link href="/contribute" className="font-bold underline">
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
  );
}

export default function ResultsPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-5">
      <Suspense fallback={<div className="h-44 animate-pulse rounded-2xl bg-surface-muted" />}>
        <ResultsContent />
      </Suspense>
    </main>
  );
}
