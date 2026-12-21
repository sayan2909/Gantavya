import { useEffect } from "react";
import { useTranslations } from "@/i18n/I18nProvider";

export function TermsPage() {
  const t = useTranslations("auth");

  useEffect(() => {
    document.title = "Terms of Use · Gantavya";
  }, []);

  return (
    <main className="mx-auto w-full space-y-6 px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      <header className="rounded-3xl border border-border bg-gradient-to-br from-surface via-surface to-blue-50/50 p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          {t("termsTitle")}
        </h1>
      </header>

      <section className="space-y-2 rounded-3xl border border-border bg-surface p-5 shadow-sm">
        <h2 className="text-base font-bold text-ink">{t("termsContribTitle")}</h2>
        <p className="text-sm leading-relaxed text-ink-muted">{t("termsContribBody")}</p>
      </section>

      <section className="space-y-2 rounded-3xl border border-border bg-surface p-5 shadow-sm">
        <h2 className="text-base font-bold text-ink">{t("termsAccuracyTitle")}</h2>
        <p className="text-sm leading-relaxed text-ink-muted">{t("termsAccuracyBody")}</p>
      </section>
    </main>
  );
}
