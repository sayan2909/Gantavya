import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { useTranslations } from "@/i18n/I18nProvider";
import { ApiClientError, loginWithGoogle, requestEmailOtp, verifyEmailOtp } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { env } from "@/lib/env";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (opts: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

function safeReturnTo(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/me";
  }
  return raw;
}

export function LoginPage() {
  const t = useTranslations("auth");
  const tApp = useTranslations("app");
  const tNav = useTranslations("nav");
  const tHome = useTranslations("home");
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnTo = safeReturnTo(params.get("returnTo"));
  const { applyAuthTokens } = useAuth();

  useEffect(() => {
    document.title = `${t("loginTitle")} · Gantavya`;
  }, [t]);

  const [consent, setConsent] = useState(false);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [resendSeconds, setResendSeconds] = useState(0);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);
  const googleDivRef = useRef<HTMLDivElement>(null);
  const consentRef = useRef(consent);
  consentRef.current = consent;

  const googleClientId = env.googleClientId;

  const showcaseSlides = useMemo(
    () => [
      {
        image: "/images/kolkata-ferry-warm.jpg",
        title: tHome("heroLine1"),
        subtitle: tHome("trust1Sub"),
      },
      {
        image: "/images/kolkata-metro-warm.jpg",
        title: tHome("trust3Title"),
        subtitle: tHome("trust3Sub"),
      },
      {
        image: "/images/kolkata-heritage-warm.jpg",
        title: tHome("trust4Title"),
        subtitle: tHome("trust4Sub"),
      },
    ],
    [tHome],
  );

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % showcaseSlides.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [showcaseSlides.length]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setTimeout(() => setResendSeconds((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);

  const handleGoogleCredential = useCallback(
    async (credential: string) => {
      if (!consentRef.current) {
        setErrorMsg(t("consentRequired"));
        return;
      }
      setErrorMsg(null);
      setBusy(true);
      try {
        const tokens = await loginWithGoogle(credential, true);
        await applyAuthTokens(tokens);
        navigate(returnTo, { replace: true });
      } catch (err) {
        setErrorMsg(err instanceof ApiClientError ? err.message : t("sendFailed"));
      } finally {
        setBusy(false);
      }
    },
    [applyAuthTokens, navigate, returnTo, t],
  );

  useEffect(() => {
    if (!googleClientId || !googleDivRef.current) return;
    let active = true;

    function initGoogle() {
      if (!active || !googleDivRef.current || !window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: (resp) => {
          if (resp.credential) {
            handleGoogleCredential(resp.credential);
          }
        },
      });
      googleDivRef.current.innerHTML = "";
      window.google.accounts.id.renderButton(googleDivRef.current, {
        theme: "outline",
        size: "large",
        width: 320,
      });
    }

    if (window.google?.accounts?.id) {
      initGoogle();
      return () => {
        active = false;
      };
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = initGoogle;
    document.head.appendChild(script);

    return () => {
      active = false;
    };
  }, [googleClientId, handleGoogleCredential]);

  async function sendOtp() {
    if (!consent) {
      setErrorMsg(t("consentRequired"));
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      await requestEmailOtp(email.trim(), consent, turnstileToken ?? undefined);
      setStep("code");
      setResendSeconds(30);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : t("sendFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestOtp(event: FormEvent) {
    event.preventDefault();
    await sendOtp();
  }

  async function handleVerifyOtp(event: FormEvent) {
    event.preventDefault();
    if (!consent) {
      setErrorMsg(t("consentRequired"));
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const tokens = await verifyEmailOtp(email.trim(), code.trim(), consent);
      await applyAuthTokens(tokens);
      navigate(returnTo, { replace: true });
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError && err.status !== 401 ? err.message : t("invalidCode"),
      );
    } finally {
      setBusy(false);
    }
  }

  const activeSlide = showcaseSlides[slideIdx];

  return (
    <main className="flex min-h-[100dvh] flex-col bg-[#efeae2] lg:grid lg:grid-cols-2 lg:bg-white">
      {/* Left 50% (Desktop) / Top Hero Banner (Mobile & Tablet) */}
      <section className="relative h-[280px] shrink-0 overflow-hidden bg-zinc-900 sm:h-[340px] lg:h-auto lg:min-h-[100dvh]">
        <img
          key={activeSlide.image}
          src={activeSlide.image}
          alt=""
          width={1200}
          height={1500}
          className="bento-fade-in hero-ambient-zoom absolute inset-0 h-full w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-zinc-950/65 to-transparent lg:h-32"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-zinc-950/88 via-zinc-950/45 to-transparent lg:h-72"
        />

        {/* Top Bar Overlaid on Photo (Mobile & Tablet includes Language + Home) */}
        <div className="absolute inset-x-4 top-4 z-10 flex items-center justify-between gap-2 sm:inset-x-6 sm:top-6 lg:inset-x-8 lg:top-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 transition hover:opacity-90"
          >
            <span className="inline-flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-white p-0.5 shadow-md lg:h-10 lg:w-10">
              <img
                src="/images/gantavya-logo.png"
                alt=""
                width={40}
                height={40}
                className="h-full w-full object-contain"
              />
            </span>
            <span className="text-sm font-bold tracking-tight text-white drop-shadow-sm lg:text-base">
              {tApp("name")}
            </span>
          </Link>

          <div className="flex items-center gap-2 lg:hidden">
            <LanguageSwitcher />
            <Link
              to="/"
              className="tap-target inline-flex items-center justify-center rounded-full border border-white/25 bg-zinc-950/70 px-4 py-2 text-xs font-bold text-white shadow-sm backdrop-blur-md transition hover:bg-zinc-950"
            >
              {tNav("home")}
            </Link>
          </div>
        </div>

        {/* Bottom-Left Headline & Capsule Indicator Dots */}
        <div className="absolute inset-x-5 bottom-11 z-10 max-w-md space-y-1.5 text-white sm:inset-x-7 sm:bottom-12 lg:inset-x-10 lg:bottom-10 lg:space-y-3">
          <h2
            key={`slide-title-${slideIdx}`}
            className="bento-fade-in text-2xl font-extrabold tracking-tight text-white sm:text-3xl xl:text-4xl"
          >
            {activeSlide.title}
          </h2>
          <p className="line-clamp-2 text-xs leading-relaxed text-stone-200 sm:text-sm">
            {activeSlide.subtitle}
          </p>
          <div className="flex items-center gap-1.5 pt-1.5 lg:pt-2">
            {showcaseSlides.map((slide, idx) => (
              <button
                key={slide.image}
                type="button"
                aria-label={`${idx + 1}: ${slide.title}`}
                onClick={() => setSlideIdx(idx)}
                className={`h-1.5 rounded-full transition-all ${
                  idx === slideIdx ? "w-8 bg-white" : "w-1.5 bg-white/45 hover:bg-white/75"
                }`}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Right 50% Form Panel (Desktop) / Elevated Rounded Sheet (Mobile & Tablet) */}
      <section className="relative z-20 -mt-7 flex flex-1 flex-col rounded-t-[28px] bg-white shadow-[0_-14px_40px_rgba(24,24,27,0.16)] lg:mt-0 lg:min-h-[100dvh] lg:rounded-none lg:shadow-none">
        {/* Subtle sheet handle pill on mobile */}
        <div aria-hidden="true" className="mx-auto mt-3 h-1 w-10 rounded-full bg-zinc-200 lg:hidden" />

        {/* Desktop Top Utility Row */}
        <div className="hidden items-center justify-end gap-2 px-10 pt-6 lg:flex">
          <LanguageSwitcher />
          <Link
            to="/"
            className="tap-target inline-flex items-center justify-center rounded-full bg-zinc-950 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-zinc-800 sm:text-sm"
          >
            {tNav("home")}
          </Link>
        </div>

        {/* Centered Auth Form */}
        <div className="flex flex-1 items-start justify-center px-5 pb-10 pt-6 sm:px-10 sm:pt-8 lg:items-center lg:py-10">
          <div className="page-enter w-full max-w-[400px] space-y-6">
            <header className="space-y-1.5">
              <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-[1.9rem]">
                {t("loginTitle")}
              </h1>
              <p className="text-sm text-zinc-500">{t("loginSubtitle")}</p>
            </header>

            {step === "email" ? (
              <form onSubmit={handleRequestOtp} className="space-y-4">
                <label className="block space-y-1.5 text-xs font-semibold text-zinc-600">
                  <span>{t("emailLabel")}</span>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    placeholder={t("emailPlaceholder")}
                    onChange={(e) => setEmail(e.target.value)}
                    className="min-h-[48px] w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm font-medium text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
                  />
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-zinc-600">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-zinc-300 accent-zinc-950"
                  />
                  <span>
                    {t("consentLabel")}{" "}
                    <Link to="/privacy" className="font-semibold text-zinc-900 underline">
                      {t("privacyLink")}
                    </Link>{" "}
                    ·{" "}
                    <Link to="/terms" className="font-semibold text-zinc-900 underline">
                      {t("termsLink")}
                    </Link>
                  </span>
                </label>

                <TurnstileWidget onToken={setTurnstileToken} />

                {errorMsg ? (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                  >
                    {errorMsg}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={busy}
                  className="tap-target flex min-h-[48px] w-full items-center justify-center rounded-lg bg-[#18181b] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-zinc-800 disabled:opacity-50"
                >
                  {busy ? "..." : t("sendCode")}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-800">
                  <span className="font-medium">
                    {email} · {t("codeExpiry")}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setStep("email");
                      setCode("");
                      setErrorMsg(null);
                    }}
                    className="font-semibold text-[#8a6536] underline"
                  >
                    {t("changeEmail")}
                  </button>
                </div>

                <label className="block space-y-1.5 text-xs font-semibold text-zinc-600">
                  <span>{t("codeLabel")}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    className="min-h-[50px] w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-center text-xl font-bold tracking-[0.35em] text-zinc-900 outline-none transition focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
                  />
                </label>

                {errorMsg ? (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                  >
                    {errorMsg}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={busy || code.length !== 6}
                  className="tap-target flex min-h-[48px] w-full items-center justify-center rounded-lg bg-[#18181b] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-zinc-800 disabled:opacity-50"
                >
                  {busy ? "..." : t("verifyCode")}
                </button>

                <button
                  type="button"
                  disabled={busy || resendSeconds > 0}
                  onClick={sendOtp}
                  className="tap-target min-h-[44px] w-full rounded-lg border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-800 transition hover:bg-zinc-50 disabled:opacity-50"
                >
                  {resendSeconds > 0 ? t("resendWait", { seconds: resendSeconds }) : t("resendNow")}
                </button>
              </form>
            )}

            {googleClientId ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="h-px flex-1 bg-zinc-200" />
                  <span className="text-xs font-medium text-zinc-400">{t("googleDivider")}</span>
                  <span aria-hidden="true" className="h-px flex-1 bg-zinc-200" />
                </div>
                <div ref={googleDivRef} className="flex min-h-[44px] justify-center" />
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </main>
  );
}
