"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useAuth } from "@/lib/auth";

export function AppHeader() {
  const tApp = useTranslations("app");
  const tNav = useTranslations("nav");
  const pathname = usePathname();
  const { user, loading } = useAuth();
  const menuRef = useRef<HTMLUListElement>(null);
  const [fallbackOpen, setFallbackOpen] = useState(false);
  const [supportsPopover, setSupportsPopover] = useState(true);

  const navItems = [
    { href: "/", label: tNav("search"), active: pathname === "/" },
    { href: "/hubs", label: tNav("hubs"), active: pathname.startsWith("/hubs") },
    { href: "/contribute", label: tNav("contribute"), active: pathname.startsWith("/contribute") },
    { href: "/trips", label: tNav("trips"), active: pathname.startsWith("/trips") },
    { href: "/about", label: tNav("about"), active: pathname.startsWith("/about") },
  ];

  useEffect(() => {
    const hasPopover =
      typeof HTMLElement !== "undefined" && Object.hasOwn(HTMLElement.prototype, "popover");
    setSupportsPopover(hasPopover);

    const media = window.matchMedia("(min-width: 768px)");
    const syncMenuAttr = () => {
      const el = menuRef.current;
      if (!el) return;
      if (media.matches) {
        el.removeAttribute("popover");
        setFallbackOpen(false);
      } else if (hasPopover) {
        el.setAttribute("popover", "auto");
      } else {
        el.removeAttribute("popover");
      }
    };

    syncMenuAttr();
    media.addEventListener("change", syncMenuAttr);
    return () => media.removeEventListener("change", syncMenuAttr);
  }, []);

  useEffect(() => {
    setFallbackOpen(false);
    const el = menuRef.current as (HTMLUListElement & { hidePopover?: () => void }) | null;
    if (el && typeof el.hidePopover === "function" && el.matches(":popover-open")) {
      el.hidePopover();
    }
  }, [pathname]);

  function handleMenuItemClick() {
    setFallbackOpen(false);
    const el = menuRef.current as (HTMLUListElement & { hidePopover?: () => void }) | null;
    if (el && typeof el.hidePopover === "function" && el.matches(":popover-open")) {
      el.hidePopover();
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex w-full items-center justify-between gap-2 px-4 py-2.5 sm:gap-3 sm:px-6 lg:px-10 xl:px-14">
        <Link
          href="/"
          className="tap-target group inline-flex min-w-0 shrink-0 items-center gap-2.5 rounded-xl px-1 transition"
        >
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0f294a] via-[#153a66] to-[#1d4ed8] text-base font-extrabold text-white shadow-sm ring-1 ring-slate-900/10 transition group-hover:scale-[1.03]">
            G
          </span>
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-base font-extrabold tracking-tight text-ink sm:text-lg">
              {tApp("name")}
            </span>
            <span className="hidden text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted sm:block">
              {tApp("tagline")}
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-1.5 sm:gap-3">
          <nav
            aria-label={tNav("search")}
            className="relative flex items-center md:rounded-full md:border md:border-slate-200/80 md:bg-slate-100/80 md:p-1"
          >
            <ul
              id="site-menu"
              ref={menuRef}
              {...(supportsPopover ? ({ popover: "auto" } as Record<string, unknown>) : {})}
              className={`site-menu gap-1 rounded-2xl border border-border bg-surface p-2 shadow-xl md:border-0 md:bg-transparent md:p-0 md:shadow-none ${
                !supportsPopover && !fallbackOpen ? "hidden md:flex" : ""
              } ${
                !supportsPopover && fallbackOpen
                  ? "fixed right-4 top-16 z-50 flex w-[min(84dvw,20rem)] flex-col"
                  : ""
              }`}
            >
              {navItems.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={item.active ? "page" : undefined}
                    onClick={handleMenuItemClick}
                    className={`tap-target relative flex w-full items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition md:min-h-[36px] md:min-w-0 md:w-auto md:rounded-full md:px-3.5 md:py-1.5 ${
                      item.active
                        ? "bg-blue-50/80 text-ink md:bg-white md:shadow-sm md:ring-1 md:ring-slate-900/5"
                        : "text-ink-muted hover:bg-surface-muted hover:text-ink md:hover:bg-white/60"
                    }`}
                  >
                    {item.active ? (
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full bg-amber-500"
                      />
                    ) : null}
                    <span>{item.label}</span>
                  </Link>
                </li>
              ))}
            </ul>

            <button
              type="button"
              {...(supportsPopover
                ? ({
                    popoverTarget: "site-menu",
                    popoverTargetAction: "toggle",
                  } as Record<string, unknown>)
                : {
                    onClick: () => setFallbackOpen((v) => !v),
                    "aria-expanded": fallbackOpen,
                  })}
              aria-controls="site-menu"
              aria-label={tNav("menu")}
              className="site-menu-trigger tap-target inline-flex items-center justify-center rounded-xl border border-border bg-surface-muted/80 px-2.5 text-ink transition hover:bg-surface-muted md:hidden"
            >
              <svg
                aria-hidden="true"
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
              </svg>
            </button>
          </nav>

          <LanguageSwitcher />
          {!loading ? (
            user ? (
              <Link
                href="/me"
                className="tap-target inline-flex max-w-[120px] items-center gap-1.5 truncate rounded-full border border-border bg-surface px-3 text-xs font-semibold text-ink shadow-sm transition hover:bg-surface-muted sm:max-w-[160px] sm:px-3.5 sm:text-sm"
              >
                <span className="truncate">{user.display_name || tNav("account")}</span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="tap-target inline-flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-[#0f294a] to-[#173b69] px-3.5 text-xs font-semibold text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:gap-1.5 sm:px-4 sm:text-sm"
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
