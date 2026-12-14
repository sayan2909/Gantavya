"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useAuth } from "@/lib/auth";

export function AppHeader() {
  const tApp = useTranslations("app");
  const tNav = useTranslations("nav");
  const { user, loading } = useAuth();

  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <Link
          href="/"
          className="tap-target inline-flex items-center gap-2 rounded-lg px-1 text-lg font-bold tracking-tight text-brand"
        >
          <span>{tApp("name")}</span>
        </Link>

        <nav aria-label={tNav("search")} className="flex flex-wrap items-center gap-1 sm:gap-2">
          <Link
            href="/hubs"
            className="tap-target inline-flex items-center rounded-lg px-2 text-sm font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            {tNav("hubs")}
          </Link>
          <Link
            href="/contribute"
            className="tap-target inline-flex items-center rounded-lg px-2 text-sm font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            {tNav("contribute")}
          </Link>
          <Link
            href="/trips"
            className="tap-target inline-flex items-center rounded-lg px-2 text-sm font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            {tNav("trips")}
          </Link>
          {!loading ? (
            user ? (
              <Link
                href="/me"
                className="tap-target inline-flex max-w-[140px] items-center truncate rounded-lg border border-border bg-surface-muted px-2.5 text-sm font-semibold text-ink"
              >
                <span className="truncate">{user.display_name || tNav("account")}</span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="tap-target inline-flex items-center rounded-lg border border-brand px-2.5 text-sm font-semibold text-brand hover:bg-surface-muted"
              >
                {tNav("signIn")}
              </Link>
            )
          ) : null}
          <LanguageSwitcher />
        </nav>
      </div>
    </header>
  );
}
