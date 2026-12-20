import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

export const metadata: Metadata = {
  title: "Help & FAQ · Gantavya",
  description: "Frequently asked questions about Gantavya fare ranges and reporting.",
  openGraph: {
    title: "Help & FAQ · Gantavya",
    description: "Frequently asked questions about Gantavya fare ranges and reporting.",
  },
};

export default async function HelpPage() {
  const t = await getTranslations("helpPage");

  return (
    <main className="mx-auto w-full space-y-6 px-4 py-7 sm:px-6 lg:px-10 xl:px-14">
      <header className="rounded-3xl bg-gradient-to-r from-[#061838] via-[#0d2f6b] to-[#134291] p-6 text-white shadow-lg sm:p-8">
        <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          {t("title")}
        </h1>
      </header>

      <div className="grid gap-4 md:grid-cols-3">
        <article className="surface-card space-y-2 rounded-2xl border border-slate-200/80 bg-white p-6">
          <h2 className="text-base font-extrabold text-ink">{t("q1")}</h2>
          <p className="text-sm leading-relaxed text-ink-muted">{t("a1")}</p>
        </article>
        <article className="surface-card space-y-2 rounded-2xl border border-slate-200/80 bg-white p-6">
          <h2 className="text-base font-extrabold text-ink">{t("q2")}</h2>
          <p className="text-sm leading-relaxed text-ink-muted">{t("a2")}</p>
        </article>
        <article className="surface-card space-y-3 rounded-2xl border border-blue-200/80 bg-blue-50/70 p-6">
          <h2 className="text-base font-extrabold text-ink">{t("q3")}</h2>
          <p className="text-sm leading-relaxed text-ink-muted">{t("a3")}</p>
          <Link
            href="/contribute"
            className="tap-target inline-flex items-center gap-2 rounded-full bg-[#1a65eb] px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#1554c7]"
          >
            <span>{t("reportLink")}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </article>
      </div>
    </main>
  );
}
