import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useTranslations } from "@/i18n/I18nProvider";
import { useAuth } from "@/lib/auth";

export function AppHeader() {
  const tApp = useTranslations("app");
  const tNav = useTranslations("nav");
  const { pathname } = useLocation();
  const { user, loading } = useAuth();
  const menuRef = useRef<HTMLUListElement>(null);
  const [fallbackOpen, setFallbackOpen] = useState(false);
  const [supportsPopover, setSupportsPopover] = useState(true);

  const navItems = [
    { href: "/", label: tNav("home"), active: pathname === "/" },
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

  if (pathname === "/login") {
    return null;
  }

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200/70 bg-[#efeae2]/90 backdrop-blur-md">
      <div className="mx-auto flex w-full items-center justify-between gap-2 px-4 py-2.5 sm:gap-4 sm:px-6 lg:px-10 xl:px-14">
        <Link
          to="/"
          className="tap-target group inline-flex min-w-0 shrink-0 items-center gap-2.5 rounded-xl px-1 transition"
        >
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-stone-200/80 bg-white p-0.5 shadow-sm transition group-hover:scale-[1.03]">
            <img
              src="/images/gantavya-logo.png"
              alt=""
              width={40}
              height={40}
              className="h-full w-full object-contain"
            />
          </span>
          <span className="truncate text-xs font-extrabold uppercase tracking-[0.22em] text-zinc-900 sm:text-sm">
            {tApp("name")}
          </span>
        </Link>

        <nav aria-label={tNav("menu")} className="relative flex items-center">
          <ul
            id="site-menu"
            ref={menuRef}
            {...(supportsPopover ? ({ popover: "auto" } as Record<string, unknown>) : {})}
            className={`site-menu gap-1 rounded-2xl border border-stone-200 bg-white p-2 text-zinc-900 shadow-xl md:gap-1 md:rounded-full md:border-stone-200/80 md:bg-white/80 md:p-1 md:shadow-sm md:backdrop-blur-md ${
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
                  to={item.href}
                  aria-current={item.active ? "page" : undefined}
                  onClick={handleMenuItemClick}
                  className={`tap-target flex w-full items-center rounded-xl px-3.5 py-2 text-xs font-semibold transition md:min-h-[36px] md:min-w-0 md:w-auto md:rounded-full md:px-4 md:py-1.5 sm:text-sm ${
                    item.active
                      ? "bg-zinc-900 text-white shadow-sm"
                      : "text-zinc-700 hover:bg-zinc-900/5 hover:text-zinc-950"
                  }`}
                >
                  <span>{item.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2.5">
          <Link
            to="/search"
            aria-label={tNav("search")}
            title={tNav("search")}
            className="tap-target inline-flex h-10 w-10 items-center justify-center rounded-full border border-stone-200/90 bg-white/80 text-zinc-800 shadow-sm backdrop-blur-sm transition hover:bg-white"
          >
            <svg
              aria-hidden="true"
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4.35-4.35" strokeLinecap="round" />
            </svg>
          </Link>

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
            className="site-menu-trigger tap-target inline-flex items-center justify-center rounded-full border border-stone-200/90 bg-white/80 px-2.5 text-zinc-900 shadow-sm transition hover:bg-white md:hidden"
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
                to="/me"
                className="tap-target inline-flex max-w-[150px] items-center gap-2 truncate rounded-full bg-zinc-900 py-1.5 pl-4 pr-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-zinc-800 sm:text-sm"
              >
                <span className="truncate">{user.display_name || tNav("account")}</span>
                <span
                  aria-hidden="true"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-zinc-900"
                >
                  →
                </span>
              </Link>
            ) : (
              <Link
                to="/login"
                className="tap-target inline-flex shrink-0 items-center gap-2 rounded-full bg-zinc-900 py-1.5 pl-4 pr-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-zinc-800 sm:text-sm"
              >
                <span>{tNav("signIn")}</span>
                <span
                  aria-hidden="true"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-zinc-900"
                >
                  →
                </span>
              </Link>
            )
          ) : null}
        </div>
      </div>
    </header>
  );
}
