import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { PlaceInput, type SelectedPlace } from "@/components/PlaceInput";
import { ReportFareSheet } from "@/components/ReportFareSheet";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { useTranslations } from "@/i18n/I18nProvider";
import {
  submitProblemReport,
  suggestLeg,
  suggestStop,
  type ProblemReportPayload,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { enqueueOfflineMutation, listOfflineQueue } from "@/lib/offline";

type ContributeTab = "fare" | "problem" | "missing" | "addStop" | "addRoute";

const STOP_TYPES = [
  "station",
  "metro_station",
  "bus_stand",
  "bus_terminus",
  "toto_stand",
  "auto_stand",
  "taxi_stand",
  "ferry_ghat",
  "airport",
  "landmark",
  "market",
  "crossing",
] as const;

const ROUTE_MODES = [
  "toto",
  "e_rickshaw",
  "shared_auto",
  "auto",
  "yellow_taxi",
  "city_bus",
  "metro",
  "local_train",
  "ferry",
] as const;

export function ContributePage() {
  const t = useTranslations("contribute");
  const tCommon = useTranslations("common");
  const tModes = useTranslations("modes");
  const { user } = useAuth();

  useEffect(() => {
    document.title = `${t("title")} · Gantavya`;
  }, [t]);

  const [tab, setTab] = useState<ContributeTab>("fare");
  const [queuedCount, setQueuedCount] = useState(0);

  const [problemKind, setProblemKind] = useState<"wrong_info" | "fare_change" | "other">(
    "wrong_info",
  );
  const [problemNote, setProblemNote] = useState("");
  const [problemHp, setProblemHp] = useState("");
  const [problemToken, setProblemToken] = useState<string | null>(null);
  const [problemBusy, setProblemBusy] = useState(false);
  const [problemStatus, setProblemStatus] = useState<string | null>(null);

  const [missingName, setMissingName] = useState("");
  const [missingDetails, setMissingDetails] = useState("");
  const [missingHp, setMissingHp] = useState("");
  const [missingToken, setMissingToken] = useState<string | null>(null);
  const [missingBusy, setMissingBusy] = useState(false);
  const [missingStatus, setMissingStatus] = useState<string | null>(null);

  const [stopName, setStopName] = useState("");
  const [stopNameBn, setStopNameBn] = useState("");
  const [stopType, setStopType] = useState<string>("toto_stand");
  const [stopLat, setStopLat] = useState("22.5726");
  const [stopLng, setStopLng] = useState("88.3639");
  const [stopHint, setStopHint] = useState("");
  const [stopToken, setStopToken] = useState<string | null>(null);
  const [stopBusy, setStopBusy] = useState(false);
  const [stopStatus, setStopStatus] = useState<string | null>(null);

  const [fromPlace, setFromPlace] = useState<SelectedPlace | null>(null);
  const [toPlace, setToPlace] = useState<SelectedPlace | null>(null);
  const [routeMode, setRouteMode] = useState<string>("toto");
  const [routeBasis, setRouteBasis] = useState<"per_person" | "per_vehicle">("per_person");
  const [routeMinutes, setRouteMinutes] = useState("15");
  const [routeLow, setRouteLow] = useState("");
  const [routeHigh, setRouteHigh] = useState("");
  const [routeToken, setRouteToken] = useState<string | null>(null);
  const [routeBusy, setRouteBusy] = useState(false);
  const [routeStatus, setRouteStatus] = useState<string | null>(null);

  const refreshQueueCount = useCallback(() => {
    listOfflineQueue().then((q) => setQueuedCount(q.length));
  }, []);

  useEffect(() => {
    refreshQueueCount();
    window.addEventListener("gantavya-queue-change", refreshQueueCount);
    return () => window.removeEventListener("gantavya-queue-change", refreshQueueCount);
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

  async function handleAddStop(event: FormEvent) {
    event.preventDefault();
    setStopBusy(true);
    setStopStatus(null);
    try {
      await suggestStop({
        name: stopName.trim(),
        name_bn: stopNameBn.trim() || undefined,
        type: stopType,
        lat: Number(stopLat),
        lng: Number(stopLng),
        landmark_hint: stopHint.trim() || undefined,
        turnstile_token: stopToken ?? undefined,
      });
      setStopName("");
      setStopNameBn("");
      setStopHint("");
      setStopStatus(t("stopSubmitted"));
    } catch {
      setStopStatus(t("submitError"));
    } finally {
      setStopBusy(false);
    }
  }

  async function handleAddRoute(event: FormEvent) {
    event.preventDefault();
    if (!fromPlace?.id || !toPlace?.id) {
      setRouteStatus(t("submitError"));
      return;
    }
    setRouteBusy(true);
    setRouteStatus(null);
    try {
      await suggestLeg({
        from_stop: fromPlace.id,
        to_stop: toPlace.id,
        mode: routeMode,
        fare_basis: routeBasis,
        typical_minutes: Number(routeMinutes),
        seed_fare_low: routeLow ? Number(routeLow) : undefined,
        seed_fare_high: routeHigh ? Number(routeHigh) : undefined,
        turnstile_token: routeToken ?? undefined,
      });
      setRouteStatus(t("routeSubmitted"));
    } catch {
      setRouteStatus(t("submitError"));
    } finally {
      setRouteBusy(false);
    }
  }

  function renderSignInGate() {
    return (
      <div className="space-y-3 rounded-3xl border border-border bg-surface p-6 text-center shadow-sm">
        <h2 className="text-base font-bold text-ink">{t("signInRequiredTitle")}</h2>
        <p className="text-sm text-ink-muted">{t("signInRequiredBody")}</p>
        <Link
          to="/login?returnTo=/contribute"
          className="tap-target inline-flex items-center justify-center rounded-full bg-brand px-6 py-2.5 text-sm font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover"
        >
          {t("signInCta")}
        </Link>
      </div>
    );
  }

  return (
    <main className="mx-auto w-full space-y-6 px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      <header className="page-enter relative overflow-hidden rounded-[28px] border border-white/80 bg-[#f6f3ee] p-6 shadow-[0_20px_54px_-24px_rgba(24,24,27,0.2)] sm:p-10">
        <img
          src="/images/kolkata-ferry-warm.jpg"
          alt=""
          width={1600}
          height={900}
          className="hero-ambient-zoom absolute inset-0 h-full w-full object-cover object-center"
        />
        <div aria-hidden="true" className="editorial-hero-scrim absolute inset-0" />
        <div className="relative z-10 space-y-2">
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-4xl">
            {t("title")}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-zinc-700 sm:text-base">
            {t("subtitle")}
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="space-y-5 lg:col-span-8">

      {queuedCount > 0 ? (
        <p className="rounded-xl border border-amber-400 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950">
          {t("queuedCount", { count: queuedCount })}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2" role="tablist">
        {(
          [
            { id: "fare", label: t("tabFare") },
            { id: "problem", label: t("tabProblem") },
            { id: "missing", label: t("tabMissing") },
            { id: "addStop", label: t("tabAddStop") },
            { id: "addRoute", label: t("tabAddRoute") },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`tap-target min-w-[8rem] flex-1 rounded-full border px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
              tab === item.id
                ? "border-zinc-900 bg-zinc-900 text-white shadow-sm"
                : "border-stone-200/80 bg-white/85 text-zinc-700 hover:bg-white hover:text-zinc-950"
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
          className="space-y-4 rounded-3xl border border-border bg-surface p-5 shadow-sm sm:p-6"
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
                  className={`tap-target rounded-full border px-3 py-2 text-xs font-semibold transition ${
                    problemKind === k.id
                      ? "border-brand bg-brand text-brand-ink shadow-sm"
                      : "border-border bg-surface-muted/60 text-ink hover:bg-surface-muted"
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
              className="w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2.5 text-base text-ink transition focus:border-highlight focus:bg-surface"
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
            className="tap-target w-full rounded-full bg-brand px-5 py-3 text-base font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover disabled:opacity-50"
          >
            {problemBusy ? "..." : t("submitProblem")}
          </button>
        </form>
      ) : null}

      {tab === "missing" ? (
        <form
          onSubmit={handleMissingSubmit}
          className="space-y-4 rounded-3xl border border-border bg-surface p-5 shadow-sm sm:p-6"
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
              className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2.5 text-base text-ink transition focus:border-highlight focus:bg-surface"
            />
          </label>

          <label className="block space-y-1 text-sm font-semibold text-ink">
            <span>{t("missingDetailsLabel")}</span>
            <textarea
              rows={3}
              value={missingDetails}
              placeholder={t("missingDetailsPlaceholder")}
              onChange={(e) => setMissingDetails(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2.5 text-base text-ink transition focus:border-highlight focus:bg-surface"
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
            className="tap-target w-full rounded-full bg-brand px-5 py-3 text-base font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover disabled:opacity-50"
          >
            {missingBusy ? "..." : t("submitMissing")}
          </button>
        </form>
      ) : null}

      {tab === "addStop"
        ? !user
          ? renderSignInGate()
          : (
            <form
              onSubmit={handleAddStop}
              className="space-y-4 rounded-3xl border border-border bg-surface p-5 shadow-sm sm:p-6"
            >
              <label className="block space-y-1 text-sm font-semibold text-ink">
                <span>{t("stopNameLabel")}</span>
                <input
                  type="text"
                  required
                  value={stopName}
                  onChange={(e) => setStopName(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2 text-base focus:border-highlight focus:bg-surface"
                />
              </label>

              <label className="block space-y-1 text-sm font-semibold text-ink">
                <span>{t("stopNameBnLabel")}</span>
                <input
                  type="text"
                  value={stopNameBn}
                  onChange={(e) => setStopNameBn(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2 text-base focus:border-highlight focus:bg-surface"
                />
              </label>

              <label className="block space-y-1 text-sm font-semibold text-ink">
                <span>{t("stopTypeLabel")}</span>
                <select
                  value={stopType}
                  onChange={(e) => setStopType(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2 text-base focus:border-highlight focus:bg-surface"
                >
                  {STOP_TYPES.map((st) => (
                    <option key={st} value={st}>
                      {st.replace(/_/g, " ")}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-sm font-semibold text-ink">
                  <span>{t("stopLatLabel")}</span>
                  <input
                    type="number"
                    step="any"
                    required
                    value={stopLat}
                    onChange={(e) => setStopLat(e.target.value)}
                    className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2 text-base focus:border-highlight focus:bg-surface"
                  />
                </label>
                <label className="block space-y-1 text-sm font-semibold text-ink">
                  <span>{t("stopLngLabel")}</span>
                  <input
                    type="number"
                    step="any"
                    required
                    value={stopLng}
                    onChange={(e) => setStopLng(e.target.value)}
                    className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2 text-base focus:border-highlight focus:bg-surface"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-sm font-semibold text-ink">
                <span>{t("stopHintLabel")}</span>
                <input
                  type="text"
                  value={stopHint}
                  onChange={(e) => setStopHint(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2 text-base focus:border-highlight focus:bg-surface"
                />
              </label>

              <TurnstileWidget onToken={setStopToken} />

              {stopStatus ? (
                <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-900">
                  {stopStatus}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={stopBusy}
                className="tap-target w-full rounded-full bg-brand px-5 py-3 text-base font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover disabled:opacity-50"
              >
                {stopBusy ? "..." : t("submitStop")}
              </button>
            </form>
          )
        : null}

      {tab === "addRoute"
        ? !user
          ? renderSignInGate()
          : (
            <form
              onSubmit={handleAddRoute}
              className="space-y-4 rounded-3xl border border-border bg-surface p-5 shadow-sm sm:p-6"
            >
              <PlaceInput
                label={t("fromStopLabel")}
                placeholder={t("stopSearchPlaceholder")}
                value={fromPlace}
                onSelect={setFromPlace}
              />
              <PlaceInput
                label={t("toStopLabel")}
                placeholder={t("stopSearchPlaceholder")}
                value={toPlace}
                onSelect={setToPlace}
              />

              <label className="block space-y-1 text-sm font-semibold text-ink">
                <span>{t("modeLabel")}</span>
                <select
                  value={routeMode}
                  onChange={(e) => setRouteMode(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2 text-base focus:border-highlight focus:bg-surface"
                >
                  {ROUTE_MODES.map((m) => (
                    <option key={m} value={m}>
                      {tModes.has(m) ? tModes(m) : m}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                {(["per_person", "per_vehicle"] as const).map((basis) => (
                  <button
                    key={basis}
                    type="button"
                    onClick={() => setRouteBasis(basis)}
                    className={`tap-target rounded-full border text-sm font-semibold transition ${
                      routeBasis === basis
                        ? "border-brand bg-brand text-brand-ink shadow-sm"
                        : "border-border bg-surface text-ink hover:bg-surface-muted"
                    }`}
                  >
                    {basis === "per_person" ? tCommon("perPerson") : tCommon("perVehicle")}
                  </button>
                ))}
              </div>

              <label className="block space-y-1 text-sm font-semibold text-ink">
                <span>{t("minutesLabel")}</span>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  required
                  value={routeMinutes}
                  onChange={(e) => setRouteMinutes(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2 text-base focus:border-highlight focus:bg-surface"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-sm font-semibold text-ink">
                  <span>{t("seedLowLabel")}</span>
                  <input
                    type="number"
                    min={0}
                    max={20000}
                    value={routeLow}
                    onChange={(e) => setRouteLow(e.target.value)}
                    className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2 text-base focus:border-highlight focus:bg-surface"
                  />
                </label>
                <label className="block space-y-1 text-sm font-semibold text-ink">
                  <span>{t("seedHighLabel")}</span>
                  <input
                    type="number"
                    min={0}
                    max={20000}
                    value={routeHigh}
                    onChange={(e) => setRouteHigh(e.target.value)}
                    className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2 text-base focus:border-highlight focus:bg-surface"
                  />
                </label>
              </div>

              <TurnstileWidget onToken={setRouteToken} />

              {routeStatus ? (
                <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-900">
                  {routeStatus}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={routeBusy}
                className="tap-target w-full rounded-full bg-brand px-5 py-3 text-base font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover disabled:opacity-50"
              >
                {routeBusy ? "..." : t("submitRoute")}
              </button>
            </form>
          )
        : null}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:col-span-4">
          <div className="editorial-card overflow-hidden rounded-[24px] border border-white/80 bg-white shadow-sm">
            <div className="relative aspect-[16/10] w-full overflow-hidden">
              <img
                src="/images/banner-commute-photo.jpg"
                alt=""
                width={640}
                height={400}
                loading="lazy"
                className="h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-zinc-950/75 via-zinc-950/20 to-transparent"
              />
              <p className="absolute bottom-3 left-4 right-4 text-sm font-bold text-white">
                {t("openSheet")}
              </p>
            </div>
            <div className="space-y-2 p-5">
              <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#8a6536]">
                {t("tabFare")}
              </p>
              <p className="text-xs leading-relaxed text-zinc-600">{t("signInRequiredBody")}</p>
            </div>
          </div>

          <div className="overflow-hidden rounded-[24px] border border-stone-200/80 bg-zinc-900 p-5 text-white shadow-lg">
            <div className="flex items-center gap-3">
              <img
                src="/images/kolkata-heritage-warm.jpg"
                alt=""
                width={64}
                height={64}
                className="h-12 w-12 rounded-full object-cover ring-2 ring-white/25"
              />
              <div>
                <p className="text-sm font-bold text-white">{t("missingStopTitle")}</p>
                <p className="text-xs text-zinc-300">{t("subtitle")}</p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
