import { useLocale, useTranslations } from "@/i18n/I18nProvider";
import { useEffect, useState, type FormEvent } from "react";
import { ButtonSpinner, InlineRouteSkeleton } from "@/components/LoadingUI";
import { PlaceInput, type SelectedPlace } from "@/components/PlaceInput";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import {
  ApiClientError,
  autocompletePlaces,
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
  const [legError, setLegError] = useState<string | null>(null);
  const [legId, setLegId] = useState("");
  const [amount, setAmount] = useState("");
  const [fareBasis, setFareBasis] = useState<"per_person" | "per_vehicle">("per_person");
  const [timeBand, setTimeBand] = useState<(typeof TIME_BANDS)[number]>("day");
  const [hp, setHp] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLegError(null);
    setErrorMsg(null);
    if (!selectedStop) {
      setStopDetail(null);
      setLegId("");
      return;
    }

    async function loadLegs(place: SelectedPlace) {
      setLoadingLegs(true);
      try {
        let stopId = place.id;
        let detail: StopDetail | null = null;

        if (stopId) {
          try {
            detail = await getStopDetail(stopId, locale);
          } catch (err) {
            if (!(err instanceof ApiClientError && err.status === 404)) {
              throw err;
            }
            stopId = null;
          }
        }

        if (!detail && place.name) {
          const ac = await autocompletePlaces(place.name, locale);
          const match = ac.results.find(
            (r) =>
              r.kind === "stop" &&
              r.id &&
              (r.name.toLowerCase() === place.name.toLowerCase() ||
                (r.name_bn && r.name_bn === place.name)),
          ) ?? ac.results.find((r) => r.kind === "stop" && r.id);
          if (match?.id) {
            detail = await getStopDetail(match.id, locale);
          }
        }

        if (!active) return;

        if (!detail) {
          setStopDetail(null);
          setLegId("");
          setLegError(
            locale === "bn"
              ? "ড্রপডাউন থেকে একটি যাচাইকৃত স্টপ নির্বাচন করুন যাতে রুট দেখা যায়।"
              : "Pick a verified transit stop from the dropdown suggestions to load its routes.",
          );
          return;
        }

        setStopDetail(detail);
        if (detail.outgoing_legs.length > 0) {
          const first = detail.outgoing_legs[0];
          setLegId(first.id);
          if (first.fare) setFareBasis(first.fare.basis);
        } else {
          setLegId("");
        }
      } catch (err) {
        if (!active) return;
        setStopDetail(null);
        setLegId("");
        setLegError(
          err instanceof Error
            ? err.message
            : locale === "bn"
              ? "রুট লোড করা যায়নি। আবার চেষ্টা করুন।"
              : "Could not load routes for this stop. Please try again.",
        );
      } finally {
        if (active) setLoadingLegs(false);
      }
    }

    void loadLegs(selectedStop);
    return () => {
      active = false;
    };
  }, [selectedStop, locale]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    setErrorMsg(null);

    if (!legId) {
      setErrorMsg(
        locale === "bn"
          ? "প্রথমে একটি শুরুর স্টপ ও রুট নির্বাচন করুন।"
          : "Please select a start stop and choose a route first.",
      );
      return;
    }

    const numericAmount = Number(amount);
    if (!amount.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 20000) {
      setErrorMsg(
        locale === "bn"
          ? "১ থেকে ২০,০০০ টাকার মধ্যে সঠিক ভাড়া লিখুন।"
          : "Please enter a valid fare amount between ₹1 and ₹20,000.",
      );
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
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message || (locale === "bn" ? "ভাড়া জমা দেওয়া যায়নি।" : "Could not submit fare report."));
      } else {
        await enqueueOfflineMutation({ kind: "fare", payload });
        setFeedback(t("queuedOffline"));
        onQueuedOrSaved?.();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-6 rounded-[26px] border border-white/85 bg-white p-5 shadow-[0_14px_38px_-22px_rgba(24,24,27,0.18)] sm:p-7"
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

      {/* Step 01: Pick start stop & route */}
      <section className="space-y-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-[11px] font-extrabold tabular-nums text-white">
            01
          </span>
          <h2 className="text-sm font-extrabold tracking-tight text-zinc-900 sm:text-base">
            {t("step1").replace(/^\d+\.\s*/, "")}
          </h2>
        </div>

        <div className="rounded-2xl border border-stone-200/80 bg-[#faf8f4] p-4 space-y-3">
          <PlaceInput
            label={t("stopSearchPlaceholder")}
            placeholder={t("stopSearchPlaceholder")}
            value={selectedStop}
            onSelect={(place) => {
              setSelectedStop(place);
              setFeedback(null);
              setErrorMsg(null);
            }}
          />

          {loadingLegs ? (
            <InlineRouteSkeleton label={t("loadingLegs")} />
          ) : legError ? (
            <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs font-medium text-amber-900">
              {legError}
            </p>
          ) : stopDetail && stopDetail.outgoing_legs.length === 0 ? (
            <p className="text-xs font-medium text-amber-800">{t("noLegsForStop")}</p>
          ) : stopDetail ? (
            <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pt-1 pr-1 sm:grid-cols-2">
              {stopDetail.outgoing_legs.map((leg) => {
                const selected = legId === leg.id;
                return (
                  <button
                    key={leg.id}
                    type="button"
                    onClick={() => {
                      setLegId(leg.id);
                      if (leg.fare) setFareBasis(leg.fare.basis);
                      setErrorMsg(null);
                    }}
                    className={`tap-target flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition sm:text-sm ${
                      selected
                        ? "border-zinc-900 bg-zinc-900 text-white shadow-sm"
                        : "border-stone-200/90 bg-white text-zinc-800 hover:border-zinc-400"
                    }`}
                  >
                    <span className="truncate">
                      {tModes.has(leg.mode) ? tModes(leg.mode as never) : leg.mode} →{" "}
                      {pickStopName(leg.to_stop, locale)}
                    </span>
                    <span className="shrink-0 rounded-full bg-black/5 px-2 py-0.5 text-[10px] font-bold opacity-90">
                      {tCommon("minutes", { count: leg.typical_minutes })}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </section>

      {/* Step 02: Amount paid & basis */}
      <section className="space-y-3 border-t border-stone-100 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#f4ece0] text-[11px] font-extrabold tabular-nums text-[#8a6536]">
              02
            </span>
            <h2 className="text-sm font-extrabold tracking-tight text-zinc-900 sm:text-base">
              {t("step2").replace(/^\d+\.\s*/, "")}
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {AMOUNT_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setAmount(String(preset));
                  setErrorMsg(null);
                }}
                className={`min-h-[32px] rounded-full border px-3 text-xs font-bold tabular-nums transition ${
                  amount === String(preset)
                    ? "border-zinc-900 bg-zinc-900 text-white shadow-sm"
                    : "border-stone-200 bg-[#faf8f4] text-zinc-700 hover:border-zinc-400 hover:bg-white"
                }`}
              >
                ₹{preset}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 rounded-2xl border border-stone-200/80 bg-[#faf8f4] p-4 sm:grid-cols-2 sm:items-end">
          <label className="block space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">
              {t("amountLabel")}
            </span>
            <div className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-[#8a6536]"
              >
                ₹
              </span>
              <input
                type="number"
                min={1}
                max={20000}
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="15"
                className="min-h-[46px] w-full rounded-xl border border-stone-200/90 bg-white pl-8 pr-4 py-2 text-[15px] font-bold tabular-nums text-zinc-900 shadow-[0_1px_2px_rgba(24,24,27,0.03)] transition placeholder:font-normal placeholder:text-zinc-400 focus:border-[#8a6536] focus:outline-none focus:ring-2 focus:ring-[#8a6536]/15"
              />
            </div>
          </label>

          <div className="space-y-1.5">
            <span className="block text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">
              Fare basis
            </span>
            <div className="grid min-h-[46px] grid-cols-2 gap-1 rounded-xl border border-stone-200/80 bg-[#f3eee5] p-1">
              {(["per_person", "per_vehicle"] as const).map((basis) => (
                <button
                  key={basis}
                  type="button"
                  onClick={() => setFareBasis(basis)}
                  className={`rounded-lg px-2 text-xs font-bold transition ${
                    fareBasis === basis
                      ? "bg-zinc-900 text-white shadow-sm"
                      : "text-zinc-600 hover:bg-white/60 hover:text-zinc-950"
                  }`}
                >
                  {basis === "per_person" ? tCommon("perPerson") : tCommon("perVehicle")}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Step 03: Time of day */}
      <section className="space-y-3 border-t border-stone-100 pt-5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#f4ece0] text-[11px] font-extrabold tabular-nums text-[#8a6536]">
            03
          </span>
          <h2 className="text-sm font-extrabold tracking-tight text-zinc-900 sm:text-base">
            {t("step3").replace(/^\d+\.\s*/, "")}
          </h2>
        </div>

        <div className="grid grid-cols-4 gap-1 rounded-2xl border border-stone-200/80 bg-[#f3eee5] p-1">
          {TIME_BANDS.map((band) => (
            <button
              key={band}
              type="button"
              onClick={() => setTimeBand(band)}
              className={`inline-flex min-h-[40px] min-w-0 items-center justify-center rounded-xl px-1.5 text-[11px] font-bold transition sm:px-3 sm:text-sm ${
                timeBand === band
                  ? "bg-zinc-900 text-white shadow-[0_4px_12px_-4px_rgba(24,24,27,0.45)]"
                  : "text-zinc-600 hover:bg-white/60 hover:text-zinc-950"
              }`}
            >
              <span className="truncate">{t(band)}</span>
            </button>
          ))}
        </div>
      </section>

      <TurnstileWidget onToken={setTurnstileToken} />

      {errorMsg ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {errorMsg}
        </p>
      ) : null}

      {feedback ? (
        <p role="status" className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800 sm:text-sm">
          <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{feedback}</span>
        </p>
      ) : null}

      {/* Balanced Submit Footer */}
      <div className="flex flex-col-reverse gap-3 border-t border-stone-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="inline-flex items-center gap-2 text-xs font-medium text-zinc-500">
          <span className="h-2 w-2 rounded-full bg-emerald-500/80" />
          <span>No login needed · Sanity-checked before publishing</span>
        </p>

        <button
          type="submit"
          disabled={submitting}
          className="tap-target inline-flex min-h-[48px] w-full shrink-0 items-center justify-center gap-2 rounded-full bg-zinc-900 px-8 py-2.5 text-sm font-bold text-white shadow-[0_12px_26px_-10px_rgba(24,24,27,0.45)] transition hover:bg-zinc-800 disabled:opacity-60 sm:w-auto"
        >
          {submitting ? <ButtonSpinner /> : null}
          <span>{t("submitFare")}</span>
          <span aria-hidden="true">→</span>
        </button>
      </div>
    </form>
  );
}
