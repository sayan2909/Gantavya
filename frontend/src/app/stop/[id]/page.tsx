import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { getStopDetail } from "@/lib/api";
import { formatFareRange, formatRupees, pickStopName } from "@/lib/format";

export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: { id: string };
}): Promise<Metadata> {
  const locale = (await getLocale()) as "en" | "bn";
  try {
    const stop = await getStopDetail(params.id, locale, 3600);
    const title = `${pickStopName(stop, locale)} · Gantavya`;
    const description =
      stop.landmark_hint ||
      `${stop.name} (${stop.type}) transport options, outgoing routes, and recent fares.`;
    return {
      title,
      description,
      openGraph: {
        title,
        description,
        type: "website",
      },
    };
  } catch {
    return {
      title: "Stop Guide · Gantavya",
      description: "Local transport stop details and fare estimates on Gantavya.",
    };
  }
}

export default async function StopDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const locale = (await getLocale()) as "en" | "bn";
  const t = await getTranslations("stopPage");
  const tCommon = await getTranslations("common");
  const tModes = await getTranslations("modes");

  let stop;
  try {
    stop = await getStopDetail(params.id, locale, 3600);
  } catch {
    notFound();
  }

  const verifiedDate = stop.last_verified_at
    ? new Date(stop.last_verified_at).toLocaleDateString(locale === "bn" ? "bn-IN" : "en-IN")
    : null;

  return (
    <main className="mx-auto w-full space-y-6 px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      <header className="space-y-3 rounded-3xl border border-border bg-gradient-to-br from-surface via-surface to-blue-50/50 p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              {pickStopName(stop, locale)}
            </h1>
            {stop.name_bn && locale === "en" ? (
              <p className="mt-0.5 text-sm text-ink-muted">{stop.name_bn}</p>
            ) : null}
          </div>
          <span className="rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            {stop.type.replace(/_/g, " ")}
          </span>
        </div>

        {stop.landmark_hint ? (
          <p className="text-sm leading-relaxed text-ink">{stop.landmark_hint}</p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {verifiedDate ? (
            <p className="text-xs text-ink-muted">{t("lastVerified", { date: verifiedDate })}</p>
          ) : null}
          <Link
            href="/"
            className="tap-target inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2 text-xs font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover"
          >
            <span>{t("searchFromHere")}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </header>

      {stop.photo_urls.length > 0 ? (
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {stop.photo_urls.map((url, idx) => (
            <div key={url} className="overflow-hidden rounded-2xl border border-border bg-surface">
              <Image
                src={url}
                alt={`${stop.name} ${idx + 1}`}
                width={640}
                height={360}
                className="h-48 w-full object-cover"
              />
            </div>
          ))}
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-ink">{t("outgoingLegs")}</h2>
        {stop.outgoing_legs.length === 0 ? (
          <p className="rounded-3xl border border-border bg-surface p-5 text-sm text-ink-muted shadow-sm">
            {t("noOutgoing")}
          </p>
        ) : (
          <ul className="space-y-3">
            {stop.outgoing_legs.map((leg) => {
              const range = leg.fare ? formatFareRange(leg.fare.low, leg.fare.high) : null;
              return (
                <li
                  key={leg.id}
                  className="space-y-2.5 rounded-3xl border border-border bg-surface p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full border border-border bg-surface-muted/70 px-3 py-1 text-xs font-bold text-ink">
                        {tModes.has(leg.mode) ? tModes(leg.mode as never) : leg.mode}
                      </span>
                      <Link
                        href={`/stop/${encodeURIComponent(leg.to_stop.id ?? "")}`}
                        className="font-bold text-highlight hover:underline"
                      >
                        → {pickStopName(leg.to_stop, locale)}
                      </Link>
                    </div>
                    <span className="text-xs font-semibold text-ink-muted">
                      {tCommon("minutes", { count: leg.typical_minutes })}
                    </span>
                  </div>

                  {leg.fare ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-ink">
                        {leg.fare.median !== null
                          ? tCommon("approx", { amount: formatRupees(leg.fare.median) })
                          : null}{" "}
                        {range ? (
                          <span className="font-normal text-ink-muted">
                            ({tCommon("range", { low: range.low, high: range.high })})
                          </span>
                        ) : null}
                      </p>
                      <ConfidenceBadge
                        confidence={leg.fare.confidence}
                        nReports={leg.fare.n_reports}
                        showReportCount={leg.fare.confidence !== "official"}
                      />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-ink">{t("recentFares")}</h2>
        {stop.recent_fares.length === 0 ? (
          <p className="rounded-3xl border border-border bg-surface p-5 text-sm text-ink-muted shadow-sm">
            {t("noRecentFares")}
          </p>
        ) : (
          <ul className="space-y-2.5">
            {stop.recent_fares.map((obs) => (
              <li
                key={obs.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-4 py-3 text-sm shadow-sm"
              >
                <span className="font-semibold text-ink">
                  {formatRupees(obs.amount)} ·{" "}
                  {obs.fare_basis === "per_vehicle"
                    ? tCommon("perVehicle")
                    : tCommon("perPerson")}
                </span>
                <span className="text-xs text-ink-muted">
                  {obs.time_band ? `${obs.time_band} · ` : ""}
                  {new Date(obs.traveled_at).toLocaleDateString(
                    locale === "bn" ? "bn-IN" : "en-IN",
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
