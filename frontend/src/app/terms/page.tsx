import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export const metadata: Metadata = {
  title: "Terms of Use · Raasta",
  description: "Raasta terms of use and contributor licence.",
};

export default async function TermsPage() {
  const t = await getTranslations("auth");

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
      <h1 className="text-2xl font-bold text-ink">{t("termsTitle")}</h1>

      <section className="space-y-1.5 rounded-2xl border border-border bg-surface p-4">
        <h2 className="text-base font-bold text-ink">{t("termsContribTitle")}</h2>
        <p className="text-sm leading-relaxed text-ink-muted">{t("termsContribBody")}</p>
      </section>

      <section className="space-y-1.5 rounded-2xl border border-border bg-surface p-4">
        <h2 className="text-base font-bold text-ink">{t("termsAccuracyTitle")}</h2>
        <p className="text-sm leading-relaxed text-ink-muted">{t("termsAccuracyBody")}</p>
      </section>
    </main>
  );
}
