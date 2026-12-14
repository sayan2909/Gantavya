"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useAuth } from "@/lib/auth";

export function AppHeader() {
  const tApp = useTranslations("app");
  const tNav = useTranslations("nav");
  const pathname = usePathname();
  const { user, loading } = useAuth();

  const navItems = [
    { href: "/", label: tNav("search"), active: pathname === "/" },
    { href: "/hubs", label: tNav("hubs"), active: pathname.startsWith("/hubs") },
    { href: "/contribute", label: tNav("contribute"), active: pathname.startsWith("/contribute") },
    { href: "/trips", label: tNav("trips"), active: pathname.startsWith("/trips") },
    { href: "/about", label: tNav("about"), active: pathname.startsWith("/about") },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="tap-target inline-flex items-center gap-2.5 rounded-xl px-1 transition hover:opacity-90"
        >
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-sm font-extrabold text-brand-ink shadow-sm">
            R
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-lg font-extrabold tracking-tight text-ink">
              {tApp("name")}
            </span>
            <span className="hidden text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted sm:block">
              {tApp("tagline")}
            </span>
          </span>
        </Link>

        <nav aria-label={tNav("search")} className="flex flex-wrap items-center gap-1 sm:gap-2">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`tap-target relative inline-flex items-center rounded-lg px-2.5 text-sm font-semibold transition ${
                item.active
                  ? "text-ink"
                  : "text-ink-muted hover:bg-surface-muted hover:text-ink"
              }`}
            >
              <span>{item.label}</span>
              {item.active ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-2.5 bottom-1 h-0.5 rounded-full bg-amber-500"
                />
              ) : null}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          {!loading ? (
            user ? (
              <Link
                href="/me"
                className="tap-target inline-flex max-w-[160px] items-center gap-1.5 truncate rounded-full border border-border bg-surface-muted px-3.5 text-sm font-semibold text-ink transition hover:bg-slate-200/70"
              >
                <span className="truncate">{user.display_name || tNav("account")}</span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="tap-target inline-flex items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-brand-ink shadow-sm transition hover:bg-brand-hover"
              >
                <span>{tNav("signIn")}</span>
                <span aria-hidden="true">→</span>
              </Link>
            )
          ) : null}
        </div>
      </div>
    </header>
  );
}
