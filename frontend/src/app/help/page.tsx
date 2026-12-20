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
      <header className="rounded-3xl border border-border bg-gradient-to-br from-surface via-surface to-blue-50/50 p-6 shadow-sm">
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          {t("title")}
        </h1>
      </header>

      <div className="space-y-4">
        <article className="space-y-1.5 rounded-3xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="text-base font-bold text-ink">{t("q1")}</h2>
          <p className="text-sm leading-relaxed text-ink-muted">{t("a1")}</p>
        </article>
        <article className="space-y-1.5 rounded-3xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="text-base font-bold text-ink">{t("q2")}</h2>
          <p className="text-sm leading-relaxed text-ink-muted">{t("a2")}</p>
        </article>
        <article className="space-y-3 rounded-3xl border border-border bg-[#eef5ff] p-5">
          <h2 className="text-base font-bold text-ink">{t("q3")}</h2>
          <p className="text-sm leading-relaxed text-ink-muted">{t("a3")}</p>
          <Link
            href="/contribute"
            className="tap-target inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2 text-xs font-bold text-brand-ink shadow-sm transition hover:bg-brand-hover"
          >
            <span>{t("reportLink")}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </article>
      </div>
    </main>
  );
}
