import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

export const metadata: Metadata = {
  title: "Help & FAQ · Raasta",
  description: "Frequently asked questions about Raasta fare ranges and reporting.",
  openGraph: {
    title: "Help & FAQ · Raasta",
    description: "Frequently asked questions about Raasta fare ranges and reporting.",
  },
};

export default async function HelpPage() {
  const t = await getTranslations("helpPage");

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
      <h1 className="text-2xl font-bold text-ink">{t("title")}</h1>

      <div className="space-y-3">
        <article className="space-y-1 rounded-2xl border border-border bg-surface p-4">
          <h2 className="text-base font-bold text-ink">{t("q1")}</h2>
          <p className="text-sm text-ink-muted">{t("a1")}</p>
        </article>
        <article className="space-y-1 rounded-2xl border border-border bg-surface p-4">
          <h2 className="text-base font-bold text-ink">{t("q2")}</h2>
          <p className="text-sm text-ink-muted">{t("a2")}</p>
        </article>
        <article className="space-y-2 rounded-2xl border border-border bg-surface p-4">
          <h2 className="text-base font-bold text-ink">{t("q3")}</h2>
          <p className="text-sm text-ink-muted">{t("a3")}</p>
          <Link
            href="/contribute"
            className="tap-target inline-flex items-center rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-brand-ink"
          >
            {t("reportLink")}
          </Link>
        </article>
      </div>
    </main>
  );
}
