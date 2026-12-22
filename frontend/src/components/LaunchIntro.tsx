import { useEffect, useState } from "react";
import { useTranslations } from "@/i18n/I18nProvider";

type IntroPhase = "closed" | "opening" | "zooming" | "done";

export function LaunchIntro() {
  const tApp = useTranslations("app");
  const tHome = useTranslations("home");
  const [phase, setPhase] = useState<IntroPhase>(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return "done";
    }
    return "closed";
  });

  useEffect(() => {
    if (phase === "done") return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const openTimer = window.setTimeout(() => setPhase("opening"), 260);
    const zoomTimer = window.setTimeout(() => setPhase("zooming"), 2150);
    const doneTimer = window.setTimeout(() => setPhase("done"), 3150);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.clearTimeout(openTimer);
      window.clearTimeout(zoomTimer);
      window.clearTimeout(doneTimer);
    };
    // Run the launch sequence once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (phase === "done") {
      document.body.style.overflow = "";
    }
  }, [phase]);

  if (phase === "done") {
    return null;
  }

  const isOpen = phase === "opening" || phase === "zooming";
  const isZooming = phase === "zooming";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${tApp("name")} intro`}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-between overflow-hidden bg-[#efeae2] px-6 py-7 text-zinc-900 sm:py-9 ${
        isZooming ? "launch-overlay-exit pointer-events-none" : ""
      }`}
    >
      {/* Warm sunlit architectural stone backdrop */}
      <img
        src="/images/kolkata-metro-warm.jpg"
        alt=""
        width={1600}
        height={900}
        className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-[0.07] blur-2xl"
      />
      <div
        aria-hidden="true"
        className="launch-grid-bg pointer-events-none absolute inset-0"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(54% 52% at 50% 48%, rgba(255,252,247,0.85) 0%, rgba(246,243,238,0.52) 48%, rgba(232,224,212,0.78) 100%)",
        }}
      />

      {/* Soft sunlit ambient bronze blooms */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-28 top-1/4 h-80 w-80 rounded-full bg-[#c9a16d]/18 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-28 bottom-1/4 h-80 w-80 rounded-full bg-[#8a6536]/14 blur-3xl"
      />

      {/* Delicate architectural transit contour curves */}
      <svg
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-500 ${
          isZooming ? "opacity-0" : "opacity-60"
        }`}
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        fill="none"
      >
        <path
          d="M-60 660 C 260 520, 420 260, 720 440 C 1020 620, 1200 300, 1500 210"
          stroke="url(#launchNetGradWarm)"
          strokeWidth="1.25"
          strokeDasharray="6 10"
        />
        <path
          d="M-80 280 C 280 420, 460 640, 720 460 C 980 280, 1180 580, 1520 640"
          stroke="rgba(24,24,27,0.08)"
          strokeWidth="1"
          strokeDasharray="3 9"
        />
        <defs>
          <linearGradient
            id="launchNetGradWarm"
            x1="0"
            y1="0"
            x2="1440"
            y2="0"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#8a6536" stopOpacity="0" />
            <stop offset="50%" stopColor="#8a6536" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#8a6536" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>

      {/* Top Brand Logo & Wordmark */}
      <div
        className={`relative z-10 flex flex-col items-center gap-1.5 pt-1 transition-all duration-500 ${
          isZooming ? "-translate-y-4 opacity-0" : "translate-y-0 opacity-100"
        }`}
      >
        <div className="flex items-center gap-2">
          <img
            src="/images/gantavya-logo.png"
            alt=""
            width={58}
            height={44}
            className="h-10 w-auto shrink-0 object-contain sm:h-11"
          />
          <span className="text-xl font-extrabold tracking-[0.2em] text-zinc-900 sm:text-2xl">
            {tApp("name").toUpperCase()}
          </span>
        </div>
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-[#8a6536]">
          {tHome("eyebrow")}
        </p>
      </div>

      {/* Centerpiece Showcase Row: Editorial Bento Cards + Sculpted Ivory Portal */}
      <div className="relative z-10 flex w-full max-w-5xl flex-1 items-center justify-center gap-8 py-3 xl:gap-14">
        {/* Left Editorial Flank (Desktop) */}
        <div
          aria-hidden="true"
          className={`hidden flex-1 flex-col items-end gap-4 transition-all duration-500 lg:flex ${
            isZooming ? "-translate-x-10 opacity-0" : "translate-x-0 opacity-100"
          }`}
        >
          <div
            className="launch-chip-in w-full max-w-[235px] rounded-2xl border border-white/90 bg-white/80 p-4 text-right shadow-[0_14px_34px_-16px_rgba(24,24,27,0.16)] backdrop-blur-xl"
            style={{ animationDelay: "120ms" }}
          >
            <div className="flex items-center justify-end gap-2.5">
              <span className="text-xs font-extrabold tracking-tight text-zinc-900">
                {tHome("trust1Title")}
              </span>
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#f5efe4] text-[#8a6536] ring-1 ring-[#8a6536]/15">
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-600">
              {tHome("trust1Sub")}
            </p>
          </div>

          <div
            className="launch-chip-in flex items-center gap-3 rounded-full border border-white/90 bg-white/80 py-1.5 pl-4 pr-1.5 shadow-[0_12px_30px_-14px_rgba(24,24,27,0.15)] backdrop-blur-xl"
            style={{ animationDelay: "240ms" }}
          >
            <div className="text-right">
              <p className="text-[11px] font-extrabold text-zinc-900">{tHome("card3Title")}</p>
              <p className="text-[10px] font-medium text-zinc-500">{tHome("trust3Title")}</p>
            </div>
            <img
              src="/images/kolkata-ferry-warm.jpg"
              alt=""
              width={48}
              height={48}
              className="h-10 w-10 rounded-full object-cover ring-2 ring-[#efeae2]"
            />
          </div>
        </div>

        {/* Center Sculpted Ivory & Bronze Transit Portal */}
        <div className="relative flex shrink-0 items-center justify-center">
          {/* Soft warm halo behind portal */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute h-[86%] w-[94%] rounded-[999px] bg-[#c9a16d]/22 blur-3xl transition-opacity duration-700 ${
              isOpen ? "opacity-90" : "opacity-35"
            }`}
          />
          {/* Subtle architectural outer hairline rings */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-4 rounded-[999px] border border-dashed border-[#8a6536]/25 transition-opacity duration-500 sm:-inset-6 ${
              isZooming ? "opacity-0" : "opacity-100"
            }`}
          />
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-9 hidden rounded-[999px] border border-zinc-900/[0.06] transition-opacity duration-500 sm:block ${
              isZooming ? "opacity-0" : "opacity-100"
            }`}
          />

          <div
            className={`launch-window-outer relative flex h-[min(56dvh,450px)] w-[min(74vw,290px)] items-center justify-center rounded-[999px] p-[16px] sm:h-[min(58dvh,480px)] sm:w-[310px] sm:p-[18px] ${
              isZooming ? "launch-window-zoom" : "launch-window-enter"
            }`}
          >
            {/* Inner glass aperture */}
            <div className="relative h-full w-full overflow-hidden rounded-[999px] bg-[#e6dfd4] shadow-[inset_0_12px_28px_rgba(24,24,27,0.2),inset_0_-6px_14px_rgba(255,255,255,0.65)] ring-1 ring-[#8a6536]/25">
              {/* Golden-hour Kolkata Metro Vista revealed behind the shutter */}
              <img
                src="/images/kolkata-metro-warm.jpg"
                alt=""
                width={900}
                height={1200}
                className={`h-full w-full object-cover object-center transition-transform duration-[1900ms] ease-out ${
                  isOpen ? "scale-100" : "scale-110"
                }`}
              />

              {/* Subtle warm glass reflection */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    "linear-gradient(155deg, rgba(255,252,245,0.24) 0%, transparent 40%, rgba(24,24,27,0.12) 100%)",
                }}
              />

              {/* Rising warm linen shutter blind */}
              <div
                aria-hidden="true"
                className={`launch-blind absolute inset-0 flex flex-col justify-end rounded-b-[40px] border-b border-stone-300/80 shadow-[0_18px_36px_rgba(24,24,27,0.18)] ${
                  isOpen ? "launch-blind-open" : ""
                }`}
              >
                <div className="mb-2.5 flex justify-center">
                  <svg
                    className="h-4 w-4 text-[#8a6536]/75"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M18 15l-6-6-6 6" />
                    <path d="M18 9l-6-6-6 6" opacity="0.55" />
                  </svg>
                </div>
                <div className="mx-auto mb-9 h-4 w-24 rounded-full border border-stone-300/90 bg-white/85 shadow-[inset_0_2px_5px_rgba(24,24,27,0.1),0_1px_0_rgba(255,255,255,0.9)] sm:w-28" />
              </div>
            </div>
          </div>
        </div>

        {/* Right Editorial Flank (Desktop) */}
        <div
          aria-hidden="true"
          className={`hidden flex-1 flex-col items-start gap-4 transition-all duration-500 lg:flex ${
            isZooming ? "translate-x-10 opacity-0" : "translate-x-0 opacity-100"
          }`}
        >
          <div
            className="launch-chip-in w-full max-w-[235px] rounded-2xl border border-white/90 bg-white/80 p-4 text-left shadow-[0_14px_34px_-16px_rgba(24,24,27,0.16)] backdrop-blur-xl"
            style={{ animationDelay: "180ms" }}
          >
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#f5efe4] text-[#8a6536] ring-1 ring-[#8a6536]/15">
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx="12" cy="12" r="9" />
                </svg>
              </span>
              <span className="text-xs font-extrabold tracking-tight text-zinc-900">
                {tHome("trust2Title")}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-600">
              {tHome("trust2Sub")}
            </p>
          </div>

          <div
            className="launch-chip-in flex items-center gap-3 rounded-full border border-white/90 bg-white/80 py-1.5 pl-1.5 pr-4 shadow-[0_12px_30px_-14px_rgba(24,24,27,0.15)] backdrop-blur-xl"
            style={{ animationDelay: "300ms" }}
          >
            <img
              src="/images/kolkata-heritage-warm.jpg"
              alt=""
              width={48}
              height={48}
              className="h-10 w-10 rounded-full object-cover ring-2 ring-[#efeae2]"
            />
            <div className="text-left">
              <p className="text-[11px] font-extrabold text-zinc-900">{tHome("trust4Title")}</p>
              <p className="text-[10px] font-medium text-zinc-500">{tHome("trust4Sub")}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Frosted White Route Instrument Dock */}
      <div
        className={`relative z-10 flex w-full max-w-xs items-center justify-between gap-3 rounded-full border border-white/95 bg-white/85 px-2.5 py-2 shadow-[0_18px_40px_-16px_rgba(24,24,27,0.18)] backdrop-blur-xl transition-all duration-500 sm:max-w-sm sm:gap-4 ${
          isZooming ? "translate-y-4 opacity-0" : "translate-y-0 opacity-100"
        }`}
      >
        {/* Origin GPS Locator Icon */}
        <div
          aria-hidden="true"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-stone-200 bg-[#f6f3ee] text-zinc-900 shadow-sm sm:h-11 sm:w-11"
        >
          <svg
            className="h-[18px] w-[18px] sm:h-5 sm:w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="2.8" fill="currentColor" stroke="none" />
            <circle cx="12" cy="12" r="7" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </svg>
        </div>

        <div className="relative flex flex-1 items-center">
          <svg
            aria-hidden="true"
            className="h-7 w-full overflow-visible"
            viewBox="0 0 200 28"
            fill="none"
          >
            <path
              d="M6 16 Q100 -2 194 16"
              stroke="#d6cfc3"
              strokeWidth="2"
              strokeDasharray="4 6"
              strokeLinecap="round"
            />
            <path
              d="M6 16 Q100 -2 194 16"
              stroke="#8a6536"
              strokeWidth="2.4"
              strokeLinecap="round"
              className={`launch-route-arc ${isOpen ? "launch-route-arc-active" : ""}`}
            />
          </svg>
          {/* Gliding charcoal/bronze route beacon */}
          <span
            aria-hidden="true"
            className={`launch-route-dot absolute top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-zinc-900 text-white shadow-[0_6px_16px_rgba(138,101,54,0.38)] ring-2 ring-white ${
              isOpen ? "launch-route-dot-active" : ""
            }`}
          >
            <svg
              className="h-3.5 w-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </span>
        </div>

        {/* Destination Location Pin Icon */}
        <div
          aria-hidden="true"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#8a6536]/25 bg-[#f5efe4] text-[#8a6536] shadow-sm sm:h-11 sm:w-11"
        >
          <svg
            className="h-[18px] w-[18px] sm:h-5 sm:w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11z" />
            <circle cx="12" cy="10" r="2.4" fill="currentColor" stroke="none" />
          </svg>
        </div>
      </div>
    </div>
  );
}
