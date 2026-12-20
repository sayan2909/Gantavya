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
      <header className="space-y-2 rounded-3xl bg-gradient-to-r from-[#061838] via-[#0d2f6b] to-[#134291] p-6 text-white shadow-lg sm:p-8">
        <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          {t("title")}
        </h1>
        <p className="max-w-3xl text-base leading-relaxed text-blue-100/90">{t("intro")}</p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="surface-card space-y-2 rounded-2xl border border-slate-200/80 bg-white p-6">
          <h2 className="text-base font-extrabold text-ink">{t("creditsTitle")}</h2>
          <p className="text-sm leading-relaxed text-ink-muted">{t("creditsBody")}</p>
        </section>

        <section className="surface-card space-y-2 rounded-2xl border border-amber-200/80 bg-amber-50/60 p-6">
          <h2 className="text-base font-extrabold text-ink">{t("disclaimerTitle")}</h2>
          <p className="text-sm leading-relaxed text-ink-muted">{t("disclaimerBody")}</p>
        </section>
      </div>

      <Link
        href="/help"
        className="tap-target inline-flex items-center gap-2 rounded-full bg-[#1a65eb] px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#1554c7]"
      >
        <span>{t("helpLink")}</span>
        <span aria-hidden="true">→</span>
      </Link>
    </main>
  );
}
