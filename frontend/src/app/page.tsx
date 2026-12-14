"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { GroupSizeStepper, type GroupSize } from "@/components/GroupSizeStepper";
import { PlaceInput, type SelectedPlace } from "@/components/PlaceInput";
import { PreferenceChips, type Preference } from "@/components/PreferenceChips";
import { searchJourneys, type SearchRequest } from "@/lib/api";

function endpointParams(prefix: "o" | "d", place: SelectedPlace, params: URLSearchParams) {
  if (place.id) {
    params.set(`${prefix}Stop`, place.id);
  } else {
    params.set(`${prefix}Lat`, String(place.lat));
    params.set(`${prefix}Lng`, String(place.lng));
  }
  params.set(`${prefix}Name`, place.name);
}

export default function HomePage() {
  const t = useTranslations("search");
  const locale = useLocale() as "en" | "bn";
  const router = useRouter();
  const queryClient = useQueryClient();

  const [origin, setOrigin] = useState<SelectedPlace | null>(null);
  const [destination, setDestination] = useState<SelectedPlace | null>(null);
  const [preference, setPreference] = useState<Preference>("cheapest");
  const [groupSize, setGroupSize] = useState<GroupSize>(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!origin || !destination) {
      setErrorMsg(t("selectBothError"));
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);

    const payload: SearchRequest = {
      origin: origin.id ? { stop_id: origin.id } : { lat: origin.lat, lng: origin.lng },
      destination: destination.id
        ? { stop_id: destination.id }
        : { lat: destination.lat, lng: destination.lng },
      preference,
      group_size: groupSize,
      lang: locale,
    };

    const params = new URLSearchParams();
    endpointParams("o", origin, params);
    endpointParams("d", destination, params);
    params.set("pref", preference);
    params.set("group", String(groupSize));

    try {
      const response = await queryClient.fetchQuery({
        queryKey: ["journey-search", params.toString(), locale],
        queryFn: () => searchJourneys(payload),
        staleTime: 60 * 1000,
      });
      queryClient.setQueryData(["search-snapshot", response.search_id], response);
    } catch {
      // Let /results display error or retry state
    } finally {
      setSubmitting(false);
    }

    router.push(`/results?${params.toString()}`);
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-6 sm:py-8">
      <section className="space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {t("headline")}
          </h1>
          <p className="text-sm text-ink-muted sm:text-base">{t("subtitle")}</p>
        </div>

        <search>
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5"
          >
            <PlaceInput
              label={t("fromLabel")}
              placeholder={t("fromPlaceholder")}
              value={origin}
              onSelect={setOrigin}
              showGps
            />

            <PlaceInput
              label={t("toLabel")}
              placeholder={t("toPlaceholder")}
              value={destination}
              onSelect={setDestination}
            />

            <PreferenceChips value={preference} onChange={setPreference} />

            <GroupSizeStepper value={groupSize} onChange={setGroupSize} />

            {errorMsg ? (
              <p role="alert" className="text-sm font-medium text-red-700">
                {errorMsg}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="tap-target flex w-full items-center justify-center rounded-xl bg-brand px-4 py-3 text-base font-bold text-brand-ink transition hover:bg-brand-hover disabled:opacity-60"
            >
              {submitting ? "..." : t("submit")}
            </button>
          </form>
        </search>
      </section>
    </main>
  );
}
