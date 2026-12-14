"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ReportFareSheet } from "@/components/ReportFareSheet";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { submitProblemReport, type ProblemReportPayload } from "@/lib/api";
import { enqueueOfflineMutation, listOfflineQueue } from "@/lib/offline";

type ContributeTab = "fare" | "problem" | "missing";

export default function ContributePage() {
  const t = useTranslations("contribute");
  const [tab, setTab] = useState<ContributeTab>("fare");
  const [queuedCount, setQueuedCount] = useState(0);

  // Problem form state
  const [problemKind, setProblemKind] = useState<"wrong_info" | "fare_change" | "other">(
    "wrong_info",
  );
  const [problemNote, setProblemNote] = useState("");
  const [problemHp, setProblemHp] = useState("");
  const [problemToken, setProblemToken] = useState<string | null>(null);
  const [problemBusy, setProblemBusy] = useState(false);
  const [problemStatus, setProblemStatus] = useState<string | null>(null);

  // Missing stop ("Add what you know") state
  const [missingName, setMissingName] = useState("");
  const [missingDetails, setMissingDetails] = useState("");
  const [missingHp, setMissingHp] = useState("");
  const [missingToken, setMissingToken] = useState<string | null>(null);
  const [missingBusy, setMissingBusy] = useState(false);
  const [missingStatus, setMissingStatus] = useState<string | null>(null);

  const refreshQueueCount = useCallback(() => {
    listOfflineQueue().then((q) => setQueuedCount(q.length));
  }, []);

  useEffect(() => {
    refreshQueueCount();
    window.addEventListener("raasta-queue-change", refreshQueueCount);
    return () => window.removeEventListener("raasta-queue-change", refreshQueueCount);
  }, [refreshQueueCount]);

  async function handleProblemSubmit(event: FormEvent) {
    event.preventDefault();
    if (!problemNote.trim()) return;
    setProblemBusy(true);
    const payload: ProblemReportPayload = {
      kind: problemKind,
      note: problemNote.trim(),
      hp: problemHp,
      turnstile_token: problemToken ?? undefined,
    };
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await enqueueOfflineMutation({ kind: "report", payload });
        setProblemStatus(t("queuedOffline"));
      } else {
        await submitProblemReport(payload);
        setProblemStatus(t("problemSaved"));
      }
      setProblemNote("");
      refreshQueueCount();
    } catch {
      await enqueueOfflineMutation({ kind: "report", payload });
      setProblemStatus(t("queuedOffline"));
      refreshQueueCount();
    } finally {
      setProblemBusy(false);
    }
  }

  async function handleMissingSubmit(event: FormEvent) {
    event.preventDefault();
    if (!missingName.trim()) return;
    setMissingBusy(true);
    const combinedNote = [missingName.trim(), missingDetails.trim()].filter(Boolean).join(" — ");
    const payload: ProblemReportPayload = {
      kind: "missing_stop",
      note: combinedNote,
      hp: missingHp,
      turnstile_token: missingToken ?? undefined,
    };
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await enqueueOfflineMutation({ kind: "report", payload });
        setMissingStatus(t("queuedOffline"));
      } else {
        await submitProblemReport(payload);
        setMissingStatus(t("missingSaved"));
      }
      setMissingName("");
      setMissingDetails("");
      refreshQueueCount();
    } catch {
      await enqueueOfflineMutation({ kind: "report", payload });
      setMissingStatus(t("queuedOffline"));
      refreshQueueCount();
    } finally {
      setMissingBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-ink">{t("title")}</h1>
        <p className="text-sm text-ink-muted">{t("subtitle")}</p>
      </header>

      {queuedCount > 0 ? (
        <p className="rounded-xl border border-amber-400 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950">
          {t("queuedCount", { count: queuedCount })}
        </p>
      ) : null}

      <div className="grid grid-cols-3 gap-2" role="tablist">
        {(
          [
            { id: "fare", label: t("tabFare") },
            { id: "problem", label: t("tabProblem") },
            { id: "missing", label: t("tabMissing") },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`tap-target rounded-xl border px-2 py-2 text-xs font-bold sm:text-sm ${
              tab === item.id
                ? "border-brand bg-brand text-brand-ink"
                : "border-border bg-surface text-ink"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "fare" ? <ReportFareSheet onQueuedOrSaved={refreshQueueCount} /> : null}

      {tab === "problem" ? (
        <form
          onSubmit={handleProblemSubmit}
          className="space-y-4 rounded-2xl border border-border bg-surface p-4 shadow-sm"
        >
          <div className="sr-only" aria-hidden="true">
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={problemHp}
              onChange={(e) => setProblemHp(e.target.value)}
            />
          </div>

          <fieldset className="space-y-1.5">
            <legend className="text-sm font-bold text-ink">{t("problemKindLabel")}</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  { id: "wrong_info", label: t("kindWrongInfo") },
                  { id: "fare_change", label: t("kindFareChange") },
                  { id: "other", label: t("kindOther") },
                ] as const
              ).map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => setProblemKind(k.id)}
                  className={`tap-target rounded-xl border px-3 py-2 text-xs font-semibold ${
                    problemKind === k.id
                      ? "border-brand bg-brand text-brand-ink"
                      : "border-border bg-surface-muted text-ink"
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </fieldset>

          <label className="block space-y-1 text-sm font-semibold text-ink">
            <span>{t("problemNoteLabel")}</span>
            <textarea
              required
              rows={3}
              value={problemNote}
              placeholder={t("problemNotePlaceholder")}
              onChange={(e) => setProblemNote(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-base"
            />
          </label>

          <TurnstileWidget onToken={setProblemToken} />

          {problemStatus ? (
            <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-900">
              {problemStatus}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={problemBusy}
            className="tap-target w-full rounded-xl bg-brand px-4 py-3 text-base font-bold text-brand-ink hover:bg-brand-hover disabled:opacity-50"
          >
            {problemBusy ? "..." : t("submitProblem")}
          </button>
        </form>
      ) : null}

      {tab === "missing" ? (
        <form
          onSubmit={handleMissingSubmit}
          className="space-y-4 rounded-2xl border border-border bg-surface p-4 shadow-sm"
        >
          <h2 className="text-base font-bold text-ink">{t("missingStopTitle")}</h2>
          <div className="sr-only" aria-hidden="true">
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={missingHp}
              onChange={(e) => setMissingHp(e.target.value)}
            />
          </div>

          <label className="block space-y-1 text-sm font-semibold text-ink">
            <span>{t("missingStopNameLabel")}</span>
            <input
              type="text"
              required
              value={missingName}
              placeholder={t("missingStopNamePlaceholder")}
              onChange={(e) => setMissingName(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-border bg-surface px-3 py-2 text-base"
            />
          </label>

          <label className="block space-y-1 text-sm font-semibold text-ink">
            <span>{t("missingDetailsLabel")}</span>
            <textarea
              rows={3}
              value={missingDetails}
              placeholder={t("missingDetailsPlaceholder")}
              onChange={(e) => setMissingDetails(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-base"
            />
          </label>

          <TurnstileWidget onToken={setMissingToken} />

          {missingStatus ? (
            <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-900">
              {missingStatus}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={missingBusy}
            className="tap-target w-full rounded-xl bg-brand px-4 py-3 text-base font-bold text-brand-ink hover:bg-brand-hover disabled:opacity-50"
          >
            {missingBusy ? "..." : t("submitMissing")}
          </button>
        </form>
      ) : null}
    </main>
  );
}
