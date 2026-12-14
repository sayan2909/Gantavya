"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { loginWithGoogle, requestEmailOtp, verifyEmailOtp } from "@/lib/api";
import { useAuth } from "@/lib/auth";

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

function LoginContent() {
  const t = useTranslations("auth");
  const router = useRouter();
  const params = useSearchParams();
  const returnTo = safeReturnTo(params.get("returnTo"));
  const { applyAuthTokens } = useAuth();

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

  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";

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
        router.replace(returnTo);
      } catch {
        setErrorMsg(t("invalidCode"));
      } finally {
        setBusy(false);
      }
    },
    [applyAuthTokens, returnTo, router, t],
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
    } catch {
      setErrorMsg(t("invalidCode"));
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
      router.replace(returnTo);
    } catch {
      setErrorMsg(t("invalidCode"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5 rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-ink">{t("loginTitle")}</h1>
        <p className="text-sm text-ink-muted">{t("loginSubtitle")}</p>
      </header>

      <label className="flex items-start gap-2.5 rounded-xl border border-border bg-surface-muted p-3 text-xs leading-relaxed text-ink">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 accent-brand"
        />
        <span>
          {t("consentLabel")}{" "}
          <Link href="/privacy" className="font-semibold text-brand underline">
            {t("privacyLink")}
          </Link>{" "}
          ·{" "}
          <Link href="/terms" className="font-semibold text-brand underline">
            {t("termsLink")}
          </Link>
        </span>
      </label>

      {googleClientId ? (
        <div className="space-y-3">
          <div ref={googleDivRef} className="flex min-h-[44px] justify-center" />
          <p className="text-center text-xs font-medium text-ink-muted">{t("googleDivider")}</p>
        </div>
      ) : null}

      {step === "email" ? (
        <form onSubmit={handleRequestOtp} className="space-y-3">
          <label className="block space-y-1 text-sm font-semibold text-ink">
            <span>{t("emailLabel")}</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              placeholder={t("emailPlaceholder")}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-base"
            />
          </label>

          <TurnstileWidget onToken={setTurnstileToken} />

          {errorMsg ? (
            <p role="alert" className="text-sm font-medium text-red-700">
              {errorMsg}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={busy}
            className="tap-target w-full rounded-xl bg-brand px-4 py-3 text-base font-bold text-brand-ink hover:bg-brand-hover disabled:opacity-50"
          >
            {busy ? "..." : t("sendCode")}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-3">
          <p className="text-xs font-medium text-ink-muted">
            {email} · {t("codeExpiry")}
          </p>

          <label className="block space-y-1 text-sm font-semibold text-ink">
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
              className="min-h-[48px] w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-center text-xl font-bold tracking-[0.35em]"
            />
          </label>

          {errorMsg ? (
            <p role="alert" className="text-sm font-medium text-red-700">
              {errorMsg}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={busy || code.length !== 6}
            className="tap-target w-full rounded-xl bg-brand px-4 py-3 text-base font-bold text-brand-ink hover:bg-brand-hover disabled:opacity-50"
          >
            {busy ? "..." : t("verifyCode")}
          </button>

          <button
            type="button"
            disabled={busy || resendSeconds > 0}
            onClick={sendOtp}
            className="tap-target w-full rounded-xl border border-border bg-surface px-4 py-2 text-sm font-semibold text-ink disabled:opacity-50"
          >
            {resendSeconds > 0 ? t("resendWait", { seconds: resendSeconds }) : t("resendNow")}
          </button>
        </form>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-6">
      <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl bg-surface-muted" />}>
        <LoginContent />
      </Suspense>
    </main>
  );
}
