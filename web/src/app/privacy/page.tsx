import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export const metadata: Metadata = {
  title: "Privacy Policy · Raasta",
  description: "Raasta DPDP Act privacy policy covering consent and account deletion.",
};

export default async function PrivacyPage() {
  const t = await getTranslations("auth");

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
      <h1 className="text-2xl font-bold text-ink">{t("privacyTitle")}</h1>
      <p className="text-base leading-relaxed text-ink">{t("privacyIntro")}</p>

      <section className="space-y-1.5 rounded-2xl border border-border bg-surface p-4">
        <h2 className="text-base font-bold text-ink">{t("privacyDataTitle")}</h2>
        <p className="text-sm leading-relaxed text-ink-muted">{t("privacyDataBody")}</p>
      </section>

      <section className="space-y-1.5 rounded-2xl border border-border bg-surface p-4">
        <h2 className="text-base font-bold text-ink">{t("privacyDeleteTitle")}</h2>
        <p className="text-sm leading-relaxed text-ink-muted">{t("privacyDeleteBody")}</p>
      </section>
    </main>
  );
}
