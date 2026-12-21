import { Link, useLocation } from "react-router-dom";
import { useTranslations } from "@/i18n/I18nProvider";

export function AppFooter() {
  const { pathname } = useLocation();
  const tApp = useTranslations("app");
  const tNav = useTranslations("nav");
  const tAuth = useTranslations("auth");
  const tAbout = useTranslations("aboutPage");
  const tHome = useTranslations("home");

  const currentYear = new Date().getFullYear();

  if (pathname === "/login") {
    return null;
  }

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const exploreLinks = [
    { to: "/", label: tNav("home") },
    { to: "/search", label: tNav("search") },
    { to: "/hubs", label: tNav("hubs") },
    { to: "/trips", label: tNav("trips") },
  ];

  const corridorLinks = [
    { to: "/route/howrah-to-esplanade", label: tHome("corridor1Name") },
    { to: "/route/sealdah-to-sector-v", label: tHome("corridor2Name") },
    { to: "/route/ultadanga-to-airport", label: tHome("corridor3Name") },
    { to: "/route/sealdah-to-howrah", label: tHome("corridor4Name") },
  ];

  const infoLinks = [
    { to: "/contribute", label: tNav("contribute") },
    { to: "/about", label: tNav("about") },
    { to: "/help", label: tAbout("helpLink") },
  ];

  return (
    <footer className="mt-auto bg-[#efeae2] px-3 pb-4 pt-4 sm:px-5 lg:px-8">
      <div className="relative mx-auto w-full overflow-hidden rounded-[24px] border border-white/10 bg-[#121214] text-stone-100 shadow-[0_18px_48px_-24px_rgba(24,24,27,0.45)]">
        {/* Subtle warm bronze ambient glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-[#8a6536]/20 blur-3xl"
        />

        <div className="relative z-10 px-5 py-6 sm:px-8 sm:py-7 lg:px-10">
          {/* Compact Top CTA Row */}
          <div className="flex flex-col gap-4 pb-6 md:flex-row md:items-center md:justify-between">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#d4a36a]">
                <span aria-hidden="true" className="live-dot h-1.5 w-1.5 rounded-full bg-[#d4a36a]" />
                <span>{tHome("searchBadge")}</span>
              </div>
              <h2 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                {tHome("readyTitle")}
              </h2>
            </div>

            <div className="flex w-full gap-2 sm:w-auto">
              <Link
                to="/search"
                className="tap-target inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-5 py-2 text-xs font-bold text-zinc-950 shadow-sm transition hover:bg-stone-200 sm:flex-initial sm:text-sm"
              >
                <span>{tHome("readyCta")}</span>
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                to="/contribute"
                className="tap-target inline-flex flex-1 items-center justify-center rounded-full border border-white/15 bg-white/5 px-5 py-2 text-xs font-semibold text-white transition hover:bg-white/10 sm:flex-initial sm:text-sm"
              >
                <span>{tHome("ctaContribute")}</span>
              </Link>
            </div>
          </div>

          {/* Compact Directory Row */}
          <div className="grid grid-cols-1 gap-6 border-t border-white/10 py-6 lg:grid-cols-12">
            <div className="flex flex-col justify-between gap-3 lg:col-span-4">
              <div className="space-y-2">
                <Link to="/" className="inline-flex items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg bg-white p-0.5 shadow-sm">
                    <img
                      src="/images/gantavya-logo.png"
                      alt=""
                      width={36}
                      height={36}
                      className="h-full w-full object-contain"
                    />
                  </span>
                  <span className="text-xs font-extrabold uppercase tracking-[0.22em] text-white">
                    {tApp("name")}
                  </span>
                </Link>
                <p className="max-w-xs text-xs leading-relaxed text-zinc-400">{tApp("tagline")}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:col-span-8">
              <div className="space-y-2">
                <h3 className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#d4a36a]">
                  {tNav("search")}
                </h3>
                <ul className="space-y-0.5">
                  {exploreLinks.map((item) => (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        className="inline-flex min-h-[32px] items-center text-xs font-medium text-zinc-300 transition hover:text-white sm:min-h-[28px]"
                      >
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2">
                <h3 className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#d4a36a]">
                  {tHome("corridorsEyebrow")}
                </h3>
                <ul className="space-y-0.5">
                  {corridorLinks.map((item) => (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        className="inline-flex min-h-[32px] items-center text-xs font-medium text-zinc-300 transition hover:text-white sm:min-h-[28px]"
                      >
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="col-span-2 space-y-2 sm:col-span-1">
                <h3 className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#d4a36a]">
                  {tNav("about")}
                </h3>
                <ul className="flex flex-wrap gap-x-4 gap-y-0.5 sm:block sm:space-y-0.5">
                  {infoLinks.map((item) => (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        className="inline-flex min-h-[32px] items-center text-xs font-medium text-zinc-300 transition hover:text-white sm:min-h-[28px]"
                      >
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Slim Bottom Utility Bar */}
          <div className="flex flex-col gap-3 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[11px] font-medium text-zinc-400">
              © {currentYear} {tApp("name")} · {tApp("tagline")}
            </p>

            <div className="flex items-center justify-between gap-4 sm:justify-end">
              <div className="flex items-center gap-4 text-[11px] font-medium text-zinc-400">
                <Link to="/privacy" className="transition hover:text-white">
                  {tAuth("privacyLink")}
                </Link>
                <Link to="/terms" className="transition hover:text-white">
                  {tAuth("termsLink")}
                </Link>
              </div>
              <button
                type="button"
                onClick={scrollToTop}
                aria-label="Back to top"
                title="Back to top"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-xs font-bold text-white transition hover:bg-white hover:text-zinc-950"
              >
                ↑
              </button>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
