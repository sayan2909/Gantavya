"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallPrompt() {
  const t = useTranslations("pwa");
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  if (!deferred || dismissed) {
    return null;
  }

  async function handleInstall() {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null);
  }

  return (
    <div className="mx-auto mt-3 w-full px-4 sm:px-6 lg:px-10 xl:px-14">
      <aside className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-sm">
        <div>
          <p className="font-bold text-ink">{t("installTitle")}</p>
          <p className="text-xs text-ink-muted">{t("installBody")}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="tap-target rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink"
          >
            {t("dismiss")}
          </button>
          <button
            type="button"
            onClick={handleInstall}
            className="tap-target rounded-xl bg-brand px-3.5 py-1.5 text-xs font-bold text-brand-ink"
          >
            {t("installButton")}
          </button>
        </div>
      </aside>
    </div>
  );
}
