"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";

export function AppHeader() {
  const tApp = useTranslations("app");
  const tNav = useTranslations("nav");

  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <Link
          href="/"
          className="tap-target inline-flex items-center gap-2 rounded-lg px-1 text-lg font-bold tracking-tight text-brand"
        >
          <span>{tApp("name")}</span>
        </Link>

        <nav aria-label={tNav("search")} className="flex items-center gap-1 sm:gap-2">
          <Link
            href="/hubs"
            className="tap-target inline-flex items-center rounded-lg px-2.5 text-sm font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            {tNav("hubs")}
          </Link>
          <Link
            href="/contribute"
            className="tap-target inline-flex items-center rounded-lg px-2.5 text-sm font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            {tNav("contribute")}
          </Link>
          <Link
            href="/trips"
            className="tap-target inline-flex items-center rounded-lg px-2.5 text-sm font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            {tNav("trips")}
          </Link>
          <LanguageSwitcher />
        </nav>
      </div>
    </header>
  );
}
