"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { PlaceInput, type SelectedPlace } from "@/components/PlaceInput";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import {
  getStopDetail,
  submitFareReport,
  type FareReportPayload,
  type StopDetail,
} from "@/lib/api";
import { pickStopName } from "@/lib/format";
import { enqueueOfflineMutation } from "@/lib/offline";

const TIME_BANDS = ["morning", "day", "evening", "night"] as const;
const AMOUNT_PRESETS = [10, 15, 20, 30, 50, 100];

export function ReportFareSheet({ onQueuedOrSaved }: { onQueuedOrSaved?: () => void }) {
  const t = useTranslations("contribute");
  const tCommon = useTranslations("common");
  const tModes = useTranslations("modes");
  const locale = useLocale() as "en" | "bn";

  const [selectedStop, setSelectedStop] = useState<SelectedPlace | null>(null);
  const [stopDetail, setStopDetail] = useState<StopDetail | null>(null);
  const [loadingLegs, setLoadingLegs] = useState(false);
  const [legId, setLegId] = useState("");
  const [amount, setAmount] = useState("");
  const [fareBasis, setFareBasis] = useState<"per_person" | "per_vehicle">("per_person");
  const [timeBand, setTimeBand] = useState<(typeof TIME_BANDS)[number]>("day");
  const [hp, setHp] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!selectedStop?.id) {
      setStopDetail(null);
      setLegId("");
      return;
    }
    setLoadingLegs(true);
    getStopDetail(selectedStop.id, locale)
      .then((detail) => {
        if (!active) return;
        setStopDetail(detail);
        if (detail.outgoing_legs.length > 0) {
          const first = detail.outgoing_legs[0];
          setLegId(first.id);
          if (first.fare) setFareBasis(first.fare.basis);
        } else {
          setLegId("");
        }
      })
      .catch(() => {
        if (active) setStopDetail(null);
      })
      .finally(() => {
        if (active) setLoadingLegs(false);
      });
    return () => {
      active = false;
    };
  }, [selectedStop, locale]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const numericAmount = Number(amount);
    if (!legId || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      return;
    }

    setSubmitting(true);
    const payload: FareReportPayload = {
      leg_id: legId,
      amount: numericAmount,
      fare_basis: fareBasis,
      time_band: timeBand,
      hp,
      turnstile_token: turnstileToken ?? undefined,
    };

    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await enqueueOfflineMutation({ kind: "fare", payload });
        setFeedback(t("queuedOffline"));
      } else {
        await submitFareReport(payload);
        setFeedback(t("fareSaved"));
      }
      setAmount("");
      onQueuedOrSaved?.();
    } catch {
      await enqueueOfflineMutation({ kind: "fare", payload });
      setFeedback(t("queuedOffline"));
      onQueuedOrSaved?.();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5 rounded-3xl border border-border bg-surface p-5 shadow-sm sm:p-6"
    >
      <div className="sr-only" aria-hidden="true">
        <input
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={hp}
          onChange={(e) => setHp(e.target.value)}
        />
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-bold text-ink">{t("step1")}</h2>
        <PlaceInput
          label={t("stopSearchPlaceholder")}
          placeholder={t("stopSearchPlaceholder")}
          value={selectedStop}
          onSelect={setSelectedStop}
        />

        {loadingLegs ? (
          <p className="text-xs text-ink-muted">{t("loadingLegs")}</p>
        ) : stopDetail && stopDetail.outgoing_legs.length === 0 ? (
          <p className="text-xs text-amber-800">{t("noLegsForStop")}</p>
        ) : stopDetail ? (
          <div className="grid grid-cols-1 gap-2 pt-1">
            {stopDetail.outgoing_legs.map((leg) => {
              const selected = legId === leg.id;
              return (
                <button
                  key={leg.id}
                  type="button"
                  onClick={() => {
                    setLegId(leg.id);
                    if (leg.fare) setFareBasis(leg.fare.basis);
                  }}
                  className={`tap-target flex items-center justify-between rounded-xl border px-3 py-2 text-left text-sm ${
                    selected
                      ? "border-brand bg-brand text-brand-ink font-semibold"
                      : "border-border bg-surface-muted text-ink"
                  }`}
                >
                  <span>
                    {tModes.has(leg.mode) ? tModes(leg.mode as never) : leg.mode} →{" "}
                    {pickStopName(leg.to_stop, locale)}
                  </span>
                  <span className="text-xs opacity-85">
                    {tCommon("minutes", { count: leg.typical_minutes })}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-bold text-ink">{t("step2")}</h2>
        <div className="flex flex-wrap gap-1.5">
          {AMOUNT_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setAmount(String(preset))}
              className={`min-h-[40px] rounded-full border px-3.5 text-sm font-semibold transition ${
                amount === String(preset)
                  ? "border-brand bg-brand text-brand-ink shadow-sm"
                  : "border-border bg-surface-muted/60 text-ink hover:bg-surface-muted"
              }`}
            >
              ₹{preset}
            </button>
          ))}
        </div>

        <label className="block space-y-1 text-xs font-semibold text-ink-muted">
          <span>{t("amountLabel")}</span>
          <input
            type="number"
            min={1}
            max={20000}
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2.5 text-base text-ink transition focus:border-highlight focus:bg-surface"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          {(["per_person", "per_vehicle"] as const).map((basis) => (
            <button
              key={basis}
              type="button"
              onClick={() => setFareBasis(basis)}
              className={`tap-target rounded-full border text-sm font-semibold transition ${
                fareBasis === basis
                  ? "border-brand bg-brand text-brand-ink shadow-sm"
                  : "border-border bg-surface text-ink hover:bg-surface-muted"
              }`}
            >
              {basis === "per_person" ? tCommon("perPerson") : tCommon("perVehicle")}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-bold text-ink">{t("step3")}</h2>
        <div className="grid grid-cols-4 gap-2">
          {TIME_BANDS.map((band) => (
            <button
              key={band}
              type="button"
              onClick={() => setTimeBand(band)}
              className={`tap-target rounded-full border px-2 text-xs font-semibold transition sm:text-sm ${
                timeBand === band
                  ? "border-brand bg-brand text-brand-ink shadow-sm"
                  : "border-border bg-surface text-ink hover:bg-surface-muted"
              }`}
            >
              {t(band)}
            </button>
          ))}
        </div>
      </div>

      <TurnstileWidget onToken={setTurnstileToken} />

      {feedback ? (
        <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-900">
          {feedback}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submitting || !legId || !amount}
        className="tap-target flex w-full items-center justify-center gap-2 rounded-full bg-brand px-5 py-3 text-base font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover disabled:opacity-50"
      >
        <span>{submitting ? "..." : t("submitFare")}</span>
        <span aria-hidden="true">→</span>
      </button>
    </form>
  );
}
