import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ButtonSpinner, DetailPageSkeleton } from "@/components/LoadingUI";
import { useSetLocale, useTranslations } from "@/i18n/I18nProvider";
import { patchMe } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function MePage() {
  const t = useTranslations("auth");
  const tNav = useTranslations("nav");
  const setAppLocale = useSetLocale();
  const navigate = useNavigate();
  const { user, loading, setUser, logout, deleteAccount } = useAuth();

  useEffect(() => {
    document.title = `${t("meTitle")} · Gantavya`;
  }, [t]);

  const [displayName, setDisplayName] = useState("");
  const [language, setLanguage] = useState<"en" | "bn">("en");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      navigate("/login?returnTo=/me", { replace: true });
      return;
    }
    if (user) {
      setDisplayName(user.display_name ?? "");
      setLanguage(user.language);
    }
  }, [loading, user, navigate]);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      const updated = await patchMe({
        display_name: displayName.trim() || null,
        language,
      });
      setUser(updated);
      setAppLocale(updated.language);
      setSavedMsg(t("profileSaved"));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not update profile.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteAccount();
      navigate("/", { replace: true });
    } finally {
      setDeleting(false);
    }
  }

  if (loading || !user) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-6 lg:px-10">
        <DetailPageSkeleton />
      </main>
    );
  }

  const labelName = user.display_name?.trim() || user.email.split("@")[0] || "U";
  const initial = labelName.charAt(0).toUpperCase();
  const isStaff = user.role === "admin" || user.role === "moderator";
  const trustPct = Math.max(5, Math.min(100, Math.round((user.trust_score / 2) * 100)));
  const isDirty =
    displayName !== (user.display_name ?? "") || language !== user.language;

  function handleReset() {
    if (!user) return;
    setDisplayName(user.display_name ?? "");
    setLanguage(user.language);
    setErrorMsg(null);
    setSavedMsg(null);
  }

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-7 sm:px-6 lg:px-10">
      {/* Framed Scenic Account Identity Banner */}
      <section className="page-enter relative overflow-hidden rounded-[28px] border border-white/85 bg-[#f6f3ee] p-6 shadow-[0_24px_60px_-24px_rgba(24,24,27,0.2)] sm:p-8">
        <img
          src="/images/kolkata-metro-warm.jpg"
          alt=""
          width={1600}
          height={900}
          className="hero-ambient-zoom absolute inset-0 h-full w-full object-cover object-center"
        />
        <div aria-hidden="true" className="editorial-hero-scrim-strong absolute inset-0" />

        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <div
              aria-hidden="true"
              className="inline-flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 border-white/90 bg-zinc-900 text-2xl font-extrabold text-white shadow-[0_12px_28px_-10px_rgba(24,24,27,0.45)] ring-2 ring-[#8a6536]/25 sm:h-20 sm:w-20 sm:text-3xl"
            >
              {initial}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#8a6536]">
                  {t("meTitle")}
                </p>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                    isStaff
                      ? "bg-zinc-900 text-white"
                      : "border border-stone-300 bg-white/85 text-zinc-700"
                  }`}
                >
                  {user.role}
                </span>
              </div>
              <h1 className="truncate text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
                {labelName}
              </h1>
              <p className="truncate text-xs font-medium text-zinc-700 sm:text-sm">
                {user.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate("/", { replace: true });
            }}
            className="tap-target inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-full border border-stone-300/90 bg-white/90 px-5 py-2.5 text-sm font-bold text-zinc-900 shadow-sm backdrop-blur-sm transition hover:border-zinc-900 hover:bg-white sm:self-center"
          >
            <svg
              aria-hidden="true"
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>{tNav("signOut")}</span>
          </button>
        </div>
      </section>

      {/* Two-Column Account Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Sidebar: Trust Score + Details + Quick Actions */}
        <aside className="space-y-5 lg:col-span-4">
          {/* Trust Score & Summary Card */}
          <section className="editorial-card rounded-[24px] border border-white/85 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#8a6536]">
                  {t("trustField")}
                </p>
                <p className="mt-1 text-4xl font-extrabold tabular-nums tracking-tight text-zinc-900">
                  {user.trust_score.toFixed(2)}
                </p>
              </div>
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#f4ece0] text-[#8a6536] ring-1 ring-[#8a6536]/15">
                <svg
                  aria-hidden="true"
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </div>

            <div className="mt-4 space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#efeae2]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#8a6536] to-zinc-900 transition-all duration-500"
                  style={{ width: `${trustPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-500">
                <span>0.10</span>
                <span>2.00 max</span>
              </div>
            </div>

            <dl className="mt-5 space-y-3 border-t border-stone-100 pt-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-xs font-semibold text-zinc-500">{t("emailField")}</dt>
                <dd className="truncate font-bold text-zinc-900">{user.email}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-xs font-semibold text-zinc-500">{t("roleField")}</dt>
                <dd className="rounded-full bg-[#f6f3ee] px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-zinc-800">
                  {user.role}
                </dd>
              </div>
            </dl>
          </section>

          {/* Quick Navigation Card */}
          <nav
            aria-label="Account shortcuts"
            className="editorial-card space-y-2 rounded-[24px] border border-white/85 bg-white p-4 shadow-sm"
          >
            <Link
              to="/trips"
              className="group flex items-center justify-between gap-3 rounded-2xl bg-[#faf8f4] p-3.5 transition hover:bg-[#f2ece2]"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white text-zinc-900 shadow-sm ring-1 ring-stone-200/80">
                  <svg
                    aria-hidden="true"
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                  </svg>
                </span>
                <span className="text-sm font-bold text-zinc-900">{t("savedTripsLink")}</span>
              </div>
              <span
                aria-hidden="true"
                className="text-sm font-bold text-zinc-400 transition group-hover:translate-x-0.5 group-hover:text-zinc-900"
              >
                →
              </span>
            </Link>

            <Link
              to="/contribute"
              className="group flex items-center justify-between gap-3 rounded-2xl bg-[#faf8f4] p-3.5 transition hover:bg-[#f2ece2]"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[#8a6536] shadow-sm ring-1 ring-stone-200/80">
                  <svg
                    aria-hidden="true"
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                  >
                    <path d="M12 5v14M5 12h14" strokeLinecap="round" />
                  </svg>
                </span>
                <span className="text-sm font-bold text-zinc-900">{tNav("contribute")}</span>
              </div>
              <span
                aria-hidden="true"
                className="text-sm font-bold text-zinc-400 transition group-hover:translate-x-0.5 group-hover:text-zinc-900"
              >
                →
              </span>
            </Link>

            {isStaff ? (
              <Link
                to="/admin"
                className="group flex items-center justify-between gap-3 rounded-2xl border border-zinc-900/10 bg-zinc-900 p-3.5 text-white shadow-sm transition hover:bg-zinc-800"
              >
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-[#f4d4a8]">
                    <svg
                      aria-hidden="true"
                      className="h-4 w-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <rect x="3" y="3" width="7" height="7" rx="1.5" />
                      <rect x="14" y="3" width="7" height="7" rx="1.5" />
                      <rect x="14" y="14" width="7" height="7" rx="1.5" />
                      <rect x="3" y="14" width="7" height="7" rx="1.5" />
                    </svg>
                  </span>
                  <span className="text-sm font-bold">{t("adminLink")}</span>
                </div>
                <span
                  aria-hidden="true"
                  className="text-sm font-bold text-white/70 transition group-hover:translate-x-0.5 group-hover:text-white"
                >
                  →
                </span>
              </Link>
            ) : null}
          </nav>
        </aside>

        {/* Right Column: Profile Settings & Danger Zone */}
        <div className="space-y-5 lg:col-span-8">
          <form
            onSubmit={handleSave}
            className="editorial-card space-y-6 rounded-[24px] border border-white/85 bg-white p-6 shadow-sm sm:p-7"
          >
            <div className="border-b border-stone-100 pb-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#8a6536]">
                Profile & Preferences
              </p>
              <h2 className="mt-1 text-xl font-extrabold tracking-tight text-zinc-900">
                Personal details
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <label className="block space-y-1.5 sm:col-span-2">
                <span className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">
                  {t("displayNameLabel")}
                </span>
                <input
                  type="text"
                  maxLength={100}
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    setSavedMsg(null);
                  }}
                  className="min-h-[48px] w-full rounded-xl border border-stone-200/90 bg-[#faf8f4] px-4 py-2.5 text-[15px] font-medium text-zinc-900 transition focus:border-[#8a6536] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8a6536]/15"
                />
              </label>

              <fieldset className="space-y-2 sm:col-span-2">
                <legend className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">
                  {t("languagePrefLabel")}
                </legend>
                <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-stone-200/80 bg-[#f3eee5] p-1 sm:max-w-md">
                  {(["en", "bn"] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => {
                        setLanguage(lang);
                        setSavedMsg(null);
                      }}
                      className={`tap-target min-h-[42px] rounded-xl text-sm font-bold transition ${
                        language === lang
                          ? "bg-zinc-900 text-white shadow-[0_4px_12px_-4px_rgba(24,24,27,0.45)]"
                          : "text-zinc-600 hover:bg-white/60 hover:text-zinc-950"
                      }`}
                    >
                      {lang === "bn" ? "বাংলা (bn)" : "English (en)"}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>

            {errorMsg ? (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
              >
                {errorMsg}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-5">
              <div className="flex min-h-[28px] items-center">
                {savedMsg ? (
                  <p
                    role="status"
                    className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-800"
                  >
                    <svg
                      aria-hidden="true"
                      className="h-3.5 w-3.5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                    >
                      <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span>{savedMsg}</span>
                  </p>
                ) : isDirty ? (
                  <p className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3.5 py-1.5 text-xs font-bold text-amber-800">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    <span>Unsaved changes</span>
                  </p>
                ) : (
                  <p className="inline-flex items-center gap-2 text-xs font-medium text-zinc-500">
                    <span className="h-2 w-2 rounded-full bg-emerald-500/80" />
                    <span>All changes saved to your account</span>
                  </p>
                )}
              </div>

              <div className="flex w-full items-center gap-2.5 sm:w-auto">
                {isDirty ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleReset}
                    className="tap-target inline-flex min-h-[48px] flex-1 items-center justify-center rounded-full border border-stone-300 bg-white px-5 py-2.5 text-sm font-bold text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-900 disabled:opacity-50 sm:flex-none"
                  >
                    {t("cancel")}
                  </button>
                ) : null}

                <button
                  type="submit"
                  disabled={saving || !isDirty}
                  className="tap-target inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-zinc-900 px-8 py-2.5 text-sm font-bold text-white shadow-[0_12px_26px_-10px_rgba(24,24,27,0.45)] transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
                >
                  {saving ? <ButtonSpinner /> : null}
                  <span>{t("saveProfile")}</span>
                </button>
              </div>
            </div>
          </form>

          {/* Refined Danger Zone Card */}
          <section className="rounded-[24px] border border-red-200/90 bg-red-50/75 p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <h2 className="text-sm font-extrabold text-red-900">
                  {t("deleteSectionTitle")}
                </h2>
                <p className="text-xs leading-relaxed text-red-900/80 sm:text-sm">
                  {t("deleteSectionBody")}
                </p>
              </div>

              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="tap-target shrink-0 self-start rounded-full border border-red-300 bg-white px-5 py-2.5 text-xs font-bold text-red-700 shadow-sm transition hover:border-red-600 hover:bg-red-50 sm:self-center sm:text-sm"
                >
                  {t("deleteButton")}
                </button>
              ) : (
                <div className="flex shrink-0 flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDelete}
                    className="tap-target inline-flex items-center gap-2 rounded-full bg-red-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-red-800 disabled:opacity-60 sm:text-sm"
                  >
                    {deleting ? <ButtonSpinner /> : null}
                    <span>{t("deleteConfirm")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="tap-target rounded-full border border-stone-300 bg-white px-5 py-2.5 text-xs font-semibold text-zinc-800 transition hover:bg-stone-50 sm:text-sm"
                  >
                    {t("cancel")}
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
