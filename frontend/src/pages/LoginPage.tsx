import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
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
  const googleDivRef = useRef<HTMLDivElement>(null);
  const consentRef = useRef(consent);
  consentRef.current = consent;

  const googleClientId = env.googleClientId;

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

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <div className="surface-elevated overflow-hidden rounded-3xl border border-slate-200/90 bg-white">
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-[#061838] via-[#1a65eb] to-[#facc15]"
        />
        <div className="space-y-6 p-6 sm:p-7">
          <header className="space-y-1.5">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">{t("loginTitle")}</h1>
            <p className="text-sm leading-relaxed text-ink-muted">{t("loginSubtitle")}</p>
          </header>

          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border bg-surface-muted/60 p-3.5 text-xs leading-relaxed text-ink">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-brand"
            />
            <span>
              {t("consentLabel")}{" "}
              <Link to="/privacy" className="font-semibold text-highlight underline">
                {t("privacyLink")}
              </Link>{" "}
              ·{" "}
              <Link to="/terms" className="font-semibold text-highlight underline">
                {t("termsLink")}
              </Link>
            </span>
          </label>

          {googleClientId ? (
            <div className="space-y-3">
              <div ref={googleDivRef} className="flex min-h-[44px] justify-center" />
              <p className="text-center text-xs font-medium text-ink-muted">
                {t("googleDivider")}
              </p>
            </div>
          ) : null}

          {step === "email" ? (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <label className="block space-y-1.5 text-sm font-semibold text-ink">
                <span>{t("emailLabel")}</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  placeholder={t("emailPlaceholder")}
                  onChange={(e) => setEmail(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2.5 text-base text-ink transition placeholder:text-ink-muted focus:border-highlight focus:bg-surface"
                />
              </label>

              <TurnstileWidget onToken={setTurnstileToken} />

              {errorMsg ? (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700"
                >
                  {errorMsg}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={busy}
                className="tap-target flex w-full items-center justify-center gap-2 rounded-full bg-[#1a65eb] px-5 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#1554c7] disabled:opacity-50"
              >
                <span>{busy ? "..." : t("sendCode")}</span>
                <span aria-hidden="true">→</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-50/70 px-3.5 py-2 text-xs text-ink">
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
                  className="font-semibold text-highlight underline"
                >
                  {t("changeEmail")}
                </button>
              </div>

              <label className="block space-y-1.5 text-sm font-semibold text-ink">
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
                  className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2 text-center text-xl font-bold tracking-[0.35em] text-ink transition focus:border-highlight focus:bg-surface"
                />
              </label>

              {errorMsg ? (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700"
                >
                  {errorMsg}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={busy || code.length !== 6}
                className="tap-target flex w-full items-center justify-center gap-2 rounded-full bg-[#1a65eb] px-5 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#1554c7] disabled:opacity-50"
              >
                <span>{busy ? "..." : t("verifyCode")}</span>
                <span aria-hidden="true">→</span>
              </button>

              <button
                type="button"
                disabled={busy || resendSeconds > 0}
                onClick={sendOtp}
                className="tap-target w-full rounded-full border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-surface-muted disabled:opacity-50"
              >
                {resendSeconds > 0 ? t("resendWait", { seconds: resendSeconds }) : t("resendNow")}
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
