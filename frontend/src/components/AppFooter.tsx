"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

export function AppFooter() {
  const tApp = useTranslations("app");
  const tNav = useTranslations("nav");
  const tAuth = useTranslations("auth");
  const tAbout = useTranslations("aboutPage");

  const links = [
    { href: "/hubs", label: tNav("hubs") },
    { href: "/contribute", label: tNav("contribute") },
    { href: "/trips", label: tNav("trips") },
    { href: "/about", label: tNav("about") },
    { href: "/help", label: tAbout("helpLink") },
    { href: "/privacy", label: tAuth("privacyLink") },
    { href: "/terms", label: tAuth("termsLink") },
  ];

  return (
    <footer className="mt-auto border-t border-slate-200/80 bg-white/80">
      <div className="mx-auto flex w-full flex-col justify-between gap-6 px-4 py-8 sm:flex-row sm:items-center sm:px-6 lg:px-10 xl:px-14">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0f294a] to-[#1d4ed8] text-sm font-extrabold text-white shadow-sm">
            G
          </span>
          <div className="leading-tight">
            <p className="text-sm font-extrabold text-ink">{tApp("name")}</p>
            <p className="text-xs text-ink-muted">{tApp("tagline")}</p>
          </div>
        </div>

        <nav aria-label={tNav("about")} className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-xs font-semibold text-ink-muted transition hover:text-ink"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
