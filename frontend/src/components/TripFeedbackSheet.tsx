import { useTranslations } from "@/i18n/I18nProvider";
import { ButtonSpinner } from "@/components/LoadingUI";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { submitTripFeedback, type Journey } from "@/lib/api";
import { enqueueOfflineMutation } from "@/lib/offline";

interface TripFeedbackSheetProps {
  journey: Journey;
  searchId?: string;
}

export function TripFeedbackSheet({ journey, searchId }: TripFeedbackSheetProps) {
  const t = useTranslations("journey");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [actualMinutes, setActualMinutes] = useState(String(journey.total_minutes));
  const [actualCost, setActualCost] = useState(
    journey.fare.true_cost !== null ? String(Math.round(journey.fare.true_cost)) : "",
  );
  const [delayMinutes, setDelayMinutes] = useState("");
  const [rating, setRating] = useState<number>(4);
  const [notes, setNotes] = useState("");
  const [hp, setHp] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);

    const payload = {
      search_id: searchId ?? null,
      journey_snapshot: journey,
      actual_minutes: actualMinutes ? Number(actualMinutes) : undefined,
      actual_cost: actualCost ? Number(actualCost) : undefined,
      delay_minutes: delayMinutes ? Number(delayMinutes) : undefined,
      rating,
      notes: notes.trim() || undefined,
      hp,
    };

    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await enqueueOfflineMutation({ kind: "feedback", payload });
      } else {
        await submitTripFeedback(payload);
      }
      setSubmitted(true);
    } catch {
      await enqueueOfflineMutation({ kind: "feedback", payload });
      setSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setSubmitted(false);
          setOpen(true);
        }}
        className="tap-target inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-zinc-800"
      >
        <svg
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        <span className="truncate">{t("tookTrip")}</span>
      </button>

      <dialog
        ref={dialogRef}
        onClose={() => setOpen(false)}
        className="m-auto w-full max-w-md rounded-3xl border border-border bg-surface p-0 text-ink shadow-xl backdrop:bg-black/50"
      >
        <div className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-ink">{t("feedbackTitle")}</h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="tap-target rounded-lg px-2.5 text-sm font-semibold text-ink-muted hover:bg-surface-muted"
            >
              {t("close")}
            </button>
          </div>

          {submitted ? (
            <p className="rounded-xl bg-emerald-50 p-4 text-sm font-medium text-emerald-900">
              {t("feedbackSuccess")}
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="sr-only" aria-hidden="true">
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={hp}
                  onChange={(e) => setHp(e.target.value)}
                />
              </div>

              <label className="block space-y-1 text-sm font-semibold text-ink">
                <span>{t("actualMinutes")}</span>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={actualMinutes}
                  onChange={(e) => setActualMinutes(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-border bg-surface-muted/50 px-3 py-2 text-base text-ink transition focus:border-highlight focus:bg-surface"
                />
              </label>

              <label className="block space-y-1 text-sm font-semibold text-ink">
                <span>{t("actualCost")}</span>
                <input
                  type="number"
                  min={0}
                  max={20000}
                  value={actualCost}
                  onChange={(e) => setActualCost(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-border bg-surface-muted/50 px-3 py-2 text-base text-ink transition focus:border-highlight focus:bg-surface"
                />
              </label>

              <label className="block space-y-1 text-sm font-semibold text-ink">
                <span>{t("delayMinutes")}</span>
                <input
                  type="number"
                  min={-60}
                  max={600}
                  value={delayMinutes}
                  onChange={(e) => setDelayMinutes(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-border bg-surface-muted/50 px-3 py-2 text-base text-ink transition focus:border-highlight focus:bg-surface"
                />
              </label>

              <fieldset className="space-y-1">
                <legend className="text-sm font-semibold text-ink">{t("rating")}</legend>
                <div className="grid grid-cols-5 gap-2">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setRating(val)}
                      className={`tap-target rounded-full border text-sm font-bold transition ${
                        rating === val
                          ? "border-brand bg-brand text-brand-ink"
                          : "border-border bg-surface text-ink hover:bg-surface-muted"
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </fieldset>

              <label className="block space-y-1 text-sm font-semibold text-ink">
                <span>{t("notes")}</span>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-border bg-surface-muted/50 px-3 py-2 text-base text-ink transition focus:border-highlight focus:bg-surface"
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="tap-target inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand px-4 py-3 text-sm font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover disabled:opacity-60"
              >
                {submitting ? <ButtonSpinner /> : null}
                <span>{t("submitFeedback")}</span>
              </button>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
