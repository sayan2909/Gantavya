"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";

export function LanguageSwitcher() {
  const locale = useLocale();
  const t = useTranslations("common");
  const router = useRouter();

  const nextLocale = locale === "bn" ? "en" : "bn";
  const label = locale === "bn" ? t("switchToEn") : t("switchToBn");

  function handleToggle() {
    document.cookie = `NEXT_LOCALE=${nextLocale}; path=/; max-age=31536000; SameSite=Lax`;
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={`${t("languageLabel")}: ${label}`}
      className="tap-target inline-flex items-center justify-center rounded-full border border-border bg-surface-muted/70 px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-surface-muted sm:text-sm"
    >
      {label}
    </button>
  );
}
