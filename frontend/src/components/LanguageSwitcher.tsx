import { useLocale, useSetLocale, useTranslations } from "@/i18n/I18nProvider";

export function LanguageSwitcher() {
  const locale = useLocale();
  const setLocale = useSetLocale();
  const t = useTranslations("common");

  const nextLocale = locale === "bn" ? "en" : "bn";
  const label = locale === "bn" ? t("switchToEn") : t("switchToBn");

  function handleToggle() {
    setLocale(nextLocale);
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={`${t("languageLabel")}: ${label}`}
      className="tap-target inline-flex items-center justify-center rounded-full border border-stone-200/90 bg-white/80 px-3.5 py-2 text-xs font-semibold text-zinc-800 shadow-sm backdrop-blur-sm transition hover:bg-white sm:text-sm"
    >
      {label}
    </button>
  );
}
