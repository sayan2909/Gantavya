"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { patchMe } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function MePage() {
  const t = useTranslations("auth");
  const tNav = useTranslations("nav");
  const router = useRouter();
  const { user, loading, setUser, logout, deleteAccount } = useAuth();

  const [displayName, setDisplayName] = useState("");
  const [language, setLanguage] = useState<"en" | "bn">("en");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login?returnTo=/me");
      return;
    }
    if (user) {
      setDisplayName(user.display_name ?? "");
      setLanguage(user.language);
    }
  }, [loading, user, router]);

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
      document.cookie = `NEXT_LOCALE=${updated.language}; path=/; max-age=31536000; SameSite=Lax`;
      setSavedMsg(t("profileSaved"));
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteAccount();
      router.replace("/");
    } finally {
      setDeleting(false);
    }
  }

  if (loading || !user) {
    return (
      <main className="mx-auto max-w-xl px-4 py-6">
        <div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-xl space-y-5 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-ink">{t("meTitle")}</h1>
        <button
          type="button"
          onClick={async () => {
            await logout();
            router.replace("/");
          }}
          className="tap-target rounded-xl border border-border bg-surface px-3.5 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
        >
          {tNav("signOut")}
        </button>
      </div>

      <section className="space-y-2 rounded-2xl border border-border bg-surface p-4 text-sm shadow-sm">
        <p>
          <span className="font-semibold text-ink-muted">{t("emailField")}: </span>
          <span className="font-medium text-ink">{user.email}</span>
        </p>
        <p>
          <span className="font-semibold text-ink-muted">{t("roleField")}: </span>
          <span className="font-medium text-ink">{user.role}</span>
        </p>
        <p>
          <span className="font-semibold text-ink-muted">{t("trustField")}: </span>
          <span className="font-medium text-ink">{user.trust_score.toFixed(2)}</span>
        </p>
      </section>

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-border bg-surface p-4 shadow-sm"
      >
        <label className="block space-y-1 text-sm font-semibold text-ink">
          <span>{t("displayNameLabel")}</span>
          <input
            type="text"
            maxLength={100}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-base"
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
                className={`tap-target rounded-xl border text-sm font-semibold ${
                  language === lang
                    ? "border-brand bg-brand text-brand-ink"
                    : "border-border bg-surface-muted text-ink"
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
          className="tap-target w-full rounded-xl bg-brand px-4 py-3 text-base font-bold text-brand-ink hover:bg-brand-hover disabled:opacity-50"
        >
          {saving ? "..." : t("saveProfile")}
        </button>
      </form>

      <div className="flex flex-wrap gap-2">
        <Link
          href="/trips"
          className="tap-target inline-flex items-center rounded-xl border border-border bg-surface px-4 py-2 text-sm font-semibold text-ink"
        >
          {t("savedTripsLink")}
        </Link>
        {user.role === "admin" || user.role === "moderator" ? (
          <Link
            href="/admin"
            className="tap-target inline-flex items-center rounded-xl border border-brand bg-surface px-4 py-2 text-sm font-semibold text-brand"
          >
            {t("adminLink")}
          </Link>
        ) : null}
      </div>

      <section className="space-y-3 rounded-2xl border border-red-300 bg-red-50 p-4">
        <h2 className="text-base font-bold text-red-900">{t("deleteSectionTitle")}</h2>
        <p className="text-sm text-red-900/90">{t("deleteSectionBody")}</p>

        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="tap-target rounded-xl border border-red-700 bg-surface px-4 py-2 text-sm font-bold text-red-700"
          >
            {t("deleteButton")}
          </button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="tap-target rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
            >
              {deleting ? "..." : t("deleteConfirm")}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="tap-target rounded-xl border border-border bg-surface px-4 py-2 text-sm font-semibold text-ink"
            >
              {t("cancel")}
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
