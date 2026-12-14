import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

export const metadata: Metadata = {
  title: "About · Raasta",
  description: "About Raasta, OpenStreetMap credits, and fare estimate disclaimer.",
  openGraph: {
    title: "About · Raasta",
    description: "About Raasta, OpenStreetMap credits, and fare estimate disclaimer.",
  },
};

export default async function AboutPage() {
  const t = await getTranslations("aboutPage");

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
      <h1 className="text-2xl font-bold text-ink">{t("title")}</h1>
      <p className="text-base leading-relaxed text-ink">{t("intro")}</p>

      <section className="space-y-1.5 rounded-2xl border border-border bg-surface p-4">
        <h2 className="text-base font-bold text-ink">{t("creditsTitle")}</h2>
        <p className="text-sm text-ink-muted">{t("creditsBody")}</p>
      </section>

      <section className="space-y-1.5 rounded-2xl border border-border bg-surface p-4">
        <h2 className="text-base font-bold text-ink">{t("disclaimerTitle")}</h2>
        <p className="text-sm text-ink-muted">{t("disclaimerBody")}</p>
      </section>

      <Link
        href="/help"
        className="tap-target inline-flex items-center rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-brand"
      >
        {t("helpLink")}
      </Link>
    </main>
  );
}
