import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { JourneyGuideView } from "@/components/JourneyGuideView";
import { DetailPageSkeleton } from "@/components/LoadingUI";
import { useTranslations } from "@/i18n/I18nProvider";
import { getSharedJourney } from "@/lib/api";

export function SharedJourneyPage() {
  const { code = "" } = useParams<{ code: string }>();
  const t = useTranslations("journey");

  useEffect(() => {
    document.title = `${t("title")} · Gantavya`;
  }, [t]);

  const query = useQuery({
    queryKey: ["shared-journey", code],
    enabled: Boolean(code),
    queryFn: () => getSharedJourney(code),
  });

  return (
    <main className="mx-auto w-full space-y-5 px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      <div className="rounded-2xl border border-stone-200/80 bg-[#f6f3ee] px-4 py-3 text-xs font-semibold text-[#8a6536]">
        {t("sharedBanner")}
      </div>

      {query.isPending ? (
        <DetailPageSkeleton />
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
        <JourneyGuideView journey={query.data.journey_snapshot} />
      )}
    </main>
  );
}
