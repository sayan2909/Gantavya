import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useTranslations } from "@/i18n/I18nProvider";
import {
  acceptHeldFare,
  downloadAdminTemplate,
  getAdminQueue,
  getCoverage,
  importAdminCsv,
  rejectHeldFare,
  resolveAdminReport,
  type AdminImportResponse,
  type AdminQueueResponse,
  type CsvImportKind,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatRupees } from "@/lib/format";

const ADMIN_TOKEN_SESSION_KEY = "gantavya_admin_token";
const IMPORT_KINDS: CsvImportKind[] = ["stops", "legs", "fares", "route_pages"];

export function AdminPage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const { user } = useAuth();

  useEffect(() => {
    document.title = `${t("title")} · Gantavya`;
  }, [t]);

  const [tokenInput, setTokenInput] = useState("");
  const [adminToken, setAdminToken] = useState("");
  const [coverage, setCoverage] = useState<Awaited<ReturnType<typeof getCoverage>> | null>(null);
  const [queue, setQueue] = useState<AdminQueueResponse | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [importKind, setImportKind] = useState<CsvImportKind>("stops");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importReport, setImportReport] = useState<AdminImportResponse | null>(null);
  const [busy, setBusy] = useState(false);

  const isStaffUser = user?.role === "admin" || user?.role === "moderator";
  const hasCredentials = isStaffUser || Boolean(adminToken);

  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem(ADMIN_TOKEN_SESSION_KEY) || "";
      if (stored) {
        setAdminToken(stored);
        setTokenInput(stored);
      }
    } catch {
      // ignore sessionStorage unavailable
    }
  }, []);

  const loadCoverage = useCallback(() => {
    getCoverage().then(setCoverage).catch(() => null);
  }, []);

  const loadQueue = useCallback(async () => {
    if (!isStaffUser && !adminToken) return;
    setAuthError(null);
    try {
      const data = await getAdminQueue(adminToken || undefined);
      setQueue(data);
    } catch {
      setQueue(null);
      setAuthError(t("authError"));
    }
  }, [isStaffUser, adminToken, t]);

  useEffect(() => {
    loadCoverage();
  }, [loadCoverage]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  function handleSaveToken(event: FormEvent) {
    event.preventDefault();
    const trimmed = tokenInput.trim();
    try {
      if (trimmed) {
        window.sessionStorage.setItem(ADMIN_TOKEN_SESSION_KEY, trimmed);
      } else {
        window.sessionStorage.removeItem(ADMIN_TOKEN_SESSION_KEY);
      }
    } catch {
      // ignore
    }
    setAdminToken(trimmed);
  }

  function handleClearToken() {
    try {
      window.sessionStorage.removeItem(ADMIN_TOKEN_SESSION_KEY);
    } catch {
      // ignore
    }
    setTokenInput("");
    setAdminToken("");
    setQueue(null);
  }

  async function handleAcceptFare(id: string) {
    await acceptHeldFare(id, adminToken || undefined);
    await loadQueue();
    loadCoverage();
  }

  async function handleRejectFare(id: string) {
    await rejectHeldFare(id, adminToken || undefined);
    await loadQueue();
  }

  async function handleResolveReport(id: string) {
    await resolveAdminReport(id, adminToken || undefined);
    await loadQueue();
  }

  async function handleImport(event: FormEvent) {
    event.preventDefault();
    if (!importFile) return;
    setBusy(true);
    setImportReport(null);
    try {
      const res = await importAdminCsv(importKind, importFile, adminToken || undefined);
      setImportReport(res);
      loadCoverage();
    } catch {
      setAuthError(t("authError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full space-y-6 px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      <header className="page-enter relative overflow-hidden rounded-[28px] border border-white/80 bg-[#f6f3ee] p-6 shadow-[0_20px_54px_-24px_rgba(24,24,27,0.2)] sm:p-8">
        <img
          src="/images/kolkata-metro-warm.jpg"
          alt=""
          width={1600}
          height={900}
          className="hero-ambient-zoom absolute inset-0 h-full w-full object-cover object-center"
        />
        <div aria-hidden="true" className="editorial-hero-scrim-strong absolute inset-0" />
        <div className="relative z-10 space-y-1">
          <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
            {t("title")}
          </h1>
          {isStaffUser && user ? (
            <p className="text-sm font-semibold text-emerald-800">
              {t("signedInAs", { email: user.email, role: user.role })}
            </p>
          ) : null}
        </div>
      </header>

      <form
        onSubmit={handleSaveToken}
        className="space-y-3 rounded-3xl border border-border bg-surface p-5 shadow-sm sm:p-6"
      >
        <label className="block space-y-1.5 text-sm font-semibold text-ink">
          <span>{t("tokenLabel")}</span>
          <input
            type="password"
            value={tokenInput}
            placeholder={t("tokenPlaceholder")}
            onChange={(e) => setTokenInput(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2 text-base text-ink transition focus:border-highlight focus:bg-surface"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            className="tap-target rounded-full bg-brand px-5 py-2 text-sm font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover"
          >
            {t("saveToken")}
          </button>
          {adminToken ? (
            <button
              type="button"
              onClick={handleClearToken}
              className="tap-target rounded-full border border-border bg-surface-muted px-5 py-2 text-sm font-semibold text-ink transition hover:bg-slate-200/70"
            >
              {t("clearToken")}
            </button>
          ) : null}
        </div>
      </form>

      {coverage ? (
        <section className="space-y-4 rounded-3xl border border-border bg-surface p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-bold text-ink">
            {t("coverageTitle")} ({coverage.zone})
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-stone-200/80 bg-[#f6f3ee] p-3.5">
              <p className="text-xs font-medium text-ink-muted">{t("stopsCount")}</p>
              <p className="text-2xl font-extrabold text-ink">{coverage.stops_count}</p>
            </div>
            <div className="rounded-2xl border border-stone-200/80 bg-[#f5efe6] p-3.5">
              <p className="text-xs font-medium text-ink-muted">{t("legsCount")}</p>
              <p className="text-2xl font-extrabold text-ink">{coverage.legs_count}</p>
            </div>
            <div className="rounded-2xl border border-stone-200/80 bg-stone-100 p-3.5">
              <p className="text-xs font-medium text-ink-muted">{t("faresCount")}</p>
              <p className="text-2xl font-extrabold text-ink">{coverage.fare_observations_count}</p>
            </div>
            <div className="rounded-2xl border border-stone-200/80 bg-emerald-50/70 p-3.5">
              <p className="text-xs font-medium text-ink-muted">{t("routePagesCount")}</p>
              <p className="text-2xl font-extrabold text-ink">{coverage.route_pages_count}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <span className="font-semibold text-ink-muted">{t("confidenceMix")}:</span>
            {Object.entries(coverage.confidence_mix).map(([conf, count]) => (
              <span key={conf} className="rounded bg-surface-muted px-2 py-0.5 font-medium text-ink">
                {conf}: {count}
              </span>
            ))}
          </div>
        </section>
      ) : null}

      {authError ? (
        <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-medium text-red-900">
          {authError}
        </p>
      ) : null}

      {hasCredentials ? (
        <>
          <section className="space-y-4 rounded-3xl border border-border bg-surface p-5 shadow-sm sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink">{t("queueTitle")}</h2>
              <button
                type="button"
                onClick={loadQueue}
                className="tap-target rounded-full border border-border bg-surface-muted px-4 py-1.5 text-xs font-semibold text-ink transition hover:bg-slate-200/70"
              >
                {t("refreshQueue")}
              </button>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-bold text-ink">{t("heldFaresTitle")}</h3>
              {!queue || queue.held_fares.length === 0 ? (
                <p className="text-sm text-ink-muted">{t("noHeldFares")}</p>
              ) : (
                <ul className="space-y-2">
                  {queue.held_fares.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted p-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-ink">
                          {item.from_name ?? "?"} → {item.to_name ?? "?"} ({item.mode ?? ""})
                        </p>
                        <p className="text-xs text-ink-muted">
                          {formatRupees(item.amount)} ·{" "}
                          {item.fare_basis === "per_vehicle"
                            ? tCommon("perVehicle")
                            : tCommon("perPerson")}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleAcceptFare(item.id)}
                          className="tap-target rounded-full bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white"
                        >
                          {t("accept")}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectFare(item.id)}
                          className="tap-target rounded-full bg-red-700 px-3.5 py-1.5 text-xs font-bold text-white"
                        >
                          {t("reject")}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2 pt-2">
              <h3 className="text-sm font-bold text-ink">{t("openReportsTitle")}</h3>
              {!queue || queue.open_reports.length === 0 ? (
                <p className="text-sm text-ink-muted">{t("noOpenReports")}</p>
              ) : (
                <ul className="space-y-2">
                  {queue.open_reports.map((rep) => (
                    <li
                      key={rep.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted p-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-ink">{rep.kind}</p>
                        <p className="text-xs text-ink-muted">{rep.note}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleResolveReport(rep.id)}
                        className="tap-target rounded-full bg-brand px-4 py-1.5 text-xs font-bold text-brand-ink"
                      >
                        {t("resolve")}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="space-y-4 rounded-3xl border border-border bg-surface p-5 shadow-sm sm:p-6">
            <h2 className="text-base font-bold text-ink">{t("importTitle")}</h2>

            <div className="flex flex-wrap gap-2">
              {IMPORT_KINDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => downloadAdminTemplate(kind, adminToken || undefined)}
                  className="tap-target rounded-full border border-border bg-surface-muted px-4 py-1.5 text-xs font-semibold text-ink transition hover:bg-slate-200"
                >
                  {t("downloadTemplate", { kind })}
                </button>
              ))}
            </div>

            <form onSubmit={handleImport} className="space-y-3 pt-1">
              <label className="block space-y-1 text-sm font-semibold text-ink">
                <span>{t("importKindLabel")}</span>
                <select
                  value={importKind}
                  onChange={(e) => setImportKind(e.target.value as CsvImportKind)}
                  className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2 text-base focus:border-highlight focus:bg-surface"
                >
                  {IMPORT_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {kind}
                    </option>
                  ))}
                </select>
              </label>

              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
                className="block w-full text-sm text-ink"
              />

              <button
                type="submit"
                disabled={busy || !importFile}
                className="tap-target w-full rounded-full bg-brand px-5 py-3 text-sm font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover disabled:opacity-50"
              >
                {busy ? "..." : t("uploadCsv")}
              </button>
            </form>

            {importReport ? (
              <div className="space-y-1 rounded-xl bg-surface-muted p-3 text-xs text-ink">
                <p className="font-bold">
                  {t("importResult", {
                    total: importReport.total_rows,
                    imported: importReport.imported,
                    duplicates: importReport.skipped_duplicates,
                    errors: importReport.errors.length,
                  })}
                </p>
                {importReport.errors.map((err) => (
                  <p key={`${err.row_number}-${err.message}`} className="text-red-800">
                    Row {err.row_number}: {err.message}
                  </p>
                ))}
              </div>
            ) : null}
          </section>
        </>
      ) : null}
    </main>
  );
}
