import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export const metadata: Metadata = {
  title: "Privacy Policy · Gantavya",
  description: "Gantavya DPDP Act privacy policy covering consent and account deletion.",
};

export default async function PrivacyPage() {
  const t = await getTranslations("auth");

  return (
    <main className="mx-auto w-full space-y-6 px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      <header className="space-y-2 rounded-3xl border border-border bg-gradient-to-br from-surface via-surface to-blue-50/50 p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          {t("privacyTitle")}
        </h1>
        <p className="text-base leading-relaxed text-ink-muted">{t("privacyIntro")}</p>
      </header>

      <section className="space-y-2 rounded-3xl border border-border bg-surface p-5 shadow-sm">
        <h2 className="text-base font-bold text-ink">{t("privacyDataTitle")}</h2>
        <p className="text-sm leading-relaxed text-ink-muted">{t("privacyDataBody")}</p>
      </section>

      <section className="space-y-2 rounded-3xl border border-border bg-surface p-5 shadow-sm">
        <h2 className="text-base font-bold text-ink">{t("privacyDeleteTitle")}</h2>
        <p className="text-sm leading-relaxed text-ink-muted">{t("privacyDeleteBody")}</p>
      </section>
    </main>
  );
}
