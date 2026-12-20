import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

export const metadata: Metadata = {
  title: "About · Gantavya",
  description: "About Gantavya, OpenStreetMap credits, and fare estimate disclaimer.",
  openGraph: {
    title: "About · Gantavya",
    description: "About Gantavya, OpenStreetMap credits, and fare estimate disclaimer.",
  },
};

export default async function AboutPage() {
  const t = await getTranslations("aboutPage");

  return (
    <main className="mx-auto w-full space-y-6 px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      <header className="space-y-2 rounded-3xl border border-border bg-gradient-to-br from-surface via-surface to-blue-50/50 p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          {t("title")}
        </h1>
        <p className="text-base leading-relaxed text-ink-muted">{t("intro")}</p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="space-y-2 rounded-3xl border border-border bg-[#eef5ff] p-5">
          <h2 className="text-base font-bold text-ink">{t("creditsTitle")}</h2>
          <p className="text-sm leading-relaxed text-ink-muted">{t("creditsBody")}</p>
        </section>

        <section className="space-y-2 rounded-3xl border border-border bg-[#fef8ea] p-5">
          <h2 className="text-base font-bold text-ink">{t("disclaimerTitle")}</h2>
          <p className="text-sm leading-relaxed text-ink-muted">{t("disclaimerBody")}</p>
        </section>
      </div>

      <Link
        href="/help"
        className="tap-target inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-brand-ink shadow-sm transition hover:bg-brand-hover"
      >
        <span>{t("helpLink")}</span>
        <span aria-hidden="true">→</span>
      </Link>
    </main>
  );
}
