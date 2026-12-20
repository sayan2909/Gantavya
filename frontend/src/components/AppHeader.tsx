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
    <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex w-full items-center justify-between gap-2 px-4 py-2.5 sm:gap-4 sm:px-6 lg:px-10 xl:px-14">
        <div className="flex items-center gap-6 lg:gap-10">
          <Link
            href="/"
            className="tap-target group inline-flex min-w-0 shrink-0 items-center gap-2.5 rounded-xl px-1 transition"
          >
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0d3b8c] to-[#1a65eb] text-base font-extrabold text-white shadow-sm transition group-hover:scale-[1.03]">
              G
            </span>
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-lg font-extrabold tracking-tight text-[#0b234d]">
                {tApp("name")}
              </span>
              <span className="hidden text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted xl:block">
                {tApp("tagline")}
              </span>
            </span>
          </Link>

          <nav aria-label={tNav("search")} className="relative flex items-center">
            <ul
              id="site-menu"
              ref={menuRef}
              {...(supportsPopover ? ({ popover: "auto" } as Record<string, unknown>) : {})}
              className={`site-menu gap-1 rounded-2xl border border-border bg-surface p-2 shadow-xl md:gap-2 md:border-0 md:bg-transparent md:p-0 md:shadow-none ${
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
                    className={`tap-target relative flex w-full items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition md:min-h-[40px] md:min-w-0 md:w-auto md:rounded-lg md:px-3 md:py-1.5 ${
                      item.active
                        ? "bg-blue-50 text-[#1a65eb] md:bg-transparent md:font-bold"
                        : "text-slate-600 hover:bg-surface-muted hover:text-ink"
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.active ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-2 left-1 w-1 rounded-full bg-[#1a65eb] md:inset-x-3 md:inset-y-auto md:bottom-0 md:h-0.5 md:w-auto"
                      />
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3">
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

          <LanguageSwitcher />
          {!loading ? (
            user ? (
              <Link
                href="/me"
                className="tap-target inline-flex max-w-[120px] items-center gap-1.5 truncate rounded-full border border-slate-200 bg-surface-muted px-3 text-xs font-semibold text-ink transition hover:bg-slate-200/70 sm:max-w-[160px] sm:px-3.5 sm:text-sm"
              >
                <span className="truncate">{user.display_name || tNav("account")}</span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="tap-target inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1a65eb] px-4 text-xs font-bold text-white shadow-sm transition hover:bg-[#1554c7] sm:px-5 sm:text-sm"
              >
                <span>{tNav("signIn")}</span>
              </Link>
            )
          ) : null}
        </div>
      </div>
    </header>
  );
}
