import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { JourneyGuideView } from "@/components/JourneyGuideView";
import { DetailPageSkeleton } from "@/components/LoadingUI";
import { useTranslations } from "@/i18n/I18nProvider";
import { getJourneySnapshot, type Journey, type SearchResponse } from "@/lib/api";

export function JourneyPage() {
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const t = useTranslations("journey");

  useEffect(() => {
    document.title = `${t("title")} · Gantavya`;
  }, [t]);

  const searchId = params.get("search_id") || "";
  const journeyId = params.get("journey_id") || "";
  const rawGroup = Number(params.get("group") || "1");
  const groupSize = (
    rawGroup === 2 || rawGroup === 3 || rawGroup === 4 ? rawGroup : 1
  ) as 1 | 2 | 3 | 4;

  const cachedSearch = searchId
    ? queryClient.getQueryData<SearchResponse>(["search-snapshot", searchId])
    : undefined;
  const cachedJourney = cachedSearch?.journeys.find((j) => j.id === journeyId);

  const query = useQuery<Journey>({
    queryKey: ["journey-detail", searchId, journeyId],
    enabled: Boolean(searchId && journeyId),
    initialData: cachedJourney,
    queryFn: () => getJourneySnapshot(searchId, journeyId),
  });

  return (
    <main className="mx-auto w-full px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      {!searchId || !journeyId ? (
        <div className="rounded-3xl border border-border bg-surface p-8 text-center shadow-sm">
          <p className="text-sm text-ink-muted">{t("notFound")}</p>
          <Link
            to="/search"
            className="tap-target mt-4 inline-flex items-center rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-brand-ink"
          >
            {t("backToResults")}
          </Link>
        </div>
      ) : query.isPending ? (
        <DetailPageSkeleton label={t("loading")} />
      ) : query.isError || !query.data ? (
        <div className="rounded-3xl border border-border bg-surface p-8 text-center shadow-sm">
          <p className="text-sm text-ink-muted">{t("notFound")}</p>
          <Link
            to="/search"
            className="tap-target mt-4 inline-flex items-center rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-brand-ink"
          >
            {t("backToResults")}
          </Link>
        </div>
      ) : (
        <JourneyGuideView journey={query.data} searchId={searchId} groupSize={groupSize} />
      )}
    </main>
  );
}
