import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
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
    try {
      const updated = await patchMe({
        display_name: displayName.trim() || null,
        language,
      });
      setUser(updated);
      setAppLocale(updated.language);
      setSavedMsg(t("profileSaved"));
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
      <main className="mx-auto w-full px-4 py-6 sm:px-6 lg:px-10 xl:px-14">
        <div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />
      </main>
    );
  }

  return (
    <main className="mx-auto w-full space-y-6 px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      <div className="page-enter relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-[28px] border border-white/80 bg-[#f6f3ee] p-6 shadow-[0_20px_54px_-24px_rgba(24,24,27,0.2)] sm:p-8">
        <img
          src="/images/kolkata-metro-warm.jpg"
          alt=""
          width={1600}
          height={900}
          className="hero-ambient-zoom absolute inset-0 h-full w-full object-cover object-center"
        />
        <div aria-hidden="true" className="editorial-hero-scrim-strong absolute inset-0" />
        <h1 className="relative z-10 text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
          {t("meTitle")}
        </h1>
        <button
          type="button"
          onClick={async () => {
            await logout();
            navigate("/", { replace: true });
          }}
          className="tap-target relative z-10 rounded-full border border-stone-300 bg-white/90 px-4 py-2 text-sm font-semibold text-zinc-900 shadow-sm backdrop-blur-sm transition hover:bg-white"
        >
          {tNav("signOut")}
        </button>
      </div>

      <section className="grid grid-cols-1 gap-3 rounded-3xl border border-border bg-surface p-5 text-sm shadow-sm sm:grid-cols-3">
        <div className="rounded-2xl bg-surface-muted/70 p-3">
          <span className="block text-xs font-semibold text-ink-muted">{t("emailField")}</span>
          <span className="mt-0.5 block truncate font-bold text-ink">{user.email}</span>
        </div>
        <div className="rounded-2xl bg-surface-muted/70 p-3">
          <span className="block text-xs font-semibold text-ink-muted">{t("roleField")}</span>
          <span className="mt-0.5 block font-bold uppercase text-ink">{user.role}</span>
        </div>
        <div className="rounded-2xl border border-stone-200/80 bg-[#f6f3ee] p-3">
          <span className="block text-xs font-semibold text-ink-muted">{t("trustField")}</span>
          <span className="mt-0.5 block font-extrabold text-highlight">
            {user.trust_score.toFixed(2)}
          </span>
        </div>
      </section>

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-3xl border border-border bg-surface p-5 shadow-sm sm:p-6"
      >
        <label className="block space-y-1.5 text-sm font-semibold text-ink">
          <span>{t("displayNameLabel")}</span>
          <input
            type="text"
            maxLength={100}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2.5 text-base text-ink transition focus:border-highlight focus:bg-surface"
          />
        </label>

        <fieldset className="space-y-1.5">
          <legend className="text-sm font-semibold text-ink">{t("languagePrefLabel")}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["en", "bn"] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setLanguage(lang)}
                className={`tap-target rounded-full border text-sm font-semibold transition ${
                  language === lang
                    ? "border-brand bg-brand text-brand-ink shadow-sm"
                    : "border-border bg-surface-muted/60 text-ink hover:bg-surface-muted"
                }`}
              >
                {lang === "bn" ? "বাংলা (bn)" : "English (en)"}
              </button>
            ))}
          </div>
        </fieldset>

        {savedMsg ? (
          <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-900">
            {savedMsg}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={saving}
          className="tap-target w-full rounded-full bg-brand px-5 py-3 text-base font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover disabled:opacity-50"
        >
          {saving ? "..." : t("saveProfile")}
        </button>
      </form>

      <div className="flex flex-wrap gap-2">
        <Link
          to="/trips"
          className="tap-target inline-flex items-center rounded-full border border-border bg-surface px-5 py-2 text-sm font-semibold text-ink shadow-sm transition hover:bg-surface-muted"
        >
          {t("savedTripsLink")}
        </Link>
        {user.role === "admin" || user.role === "moderator" ? (
          <Link
            to="/admin"
            className="tap-target inline-flex items-center rounded-full border border-brand bg-surface px-5 py-2 text-sm font-semibold text-brand transition hover:bg-surface-muted"
          >
            {t("adminLink")}
          </Link>
        ) : null}
      </div>

      <section className="space-y-3 rounded-3xl border border-red-300 bg-red-50 p-5">
        <h2 className="text-base font-bold text-red-900">{t("deleteSectionTitle")}</h2>
        <p className="text-sm text-red-900/90">{t("deleteSectionBody")}</p>

        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="tap-target rounded-full border border-red-700 bg-surface px-5 py-2 text-sm font-bold text-red-700 transition hover:bg-red-50"
          >
            {t("deleteButton")}
          </button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="tap-target rounded-full bg-red-700 px-5 py-2 text-sm font-bold text-white disabled:opacity-50"
            >
              {deleting ? "..." : t("deleteConfirm")}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="tap-target rounded-full border border-border bg-surface px-5 py-2 text-sm font-semibold text-ink"
            >
              {t("cancel")}
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
