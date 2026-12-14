"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { JourneyGuideView } from "@/components/JourneyGuideView";
import { getSharedJourney } from "@/lib/api";

export default function SharedJourneyPage() {
  const params = useParams<{ code: string }>();
  const code = params.code;
  const t = useTranslations("journey");

  const query = useQuery({
    queryKey: ["shared-journey", code],
    enabled: Boolean(code),
    queryFn: () => getSharedJourney(code),
  });

  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-5">
      <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-900">
        {t("sharedBanner")}
      </div>

      {query.isPending ? (
        <div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />
      ) : query.isError || !query.data ? (
        <div className="rounded-2xl border border-border bg-surface p-6 text-center">
          <p className="text-sm text-ink-muted">{t("notFound")}</p>
          <Link
            href="/"
            className="tap-target mt-4 inline-flex items-center rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-ink"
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
