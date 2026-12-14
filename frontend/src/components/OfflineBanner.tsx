"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

export function OfflineBanner({ forceVisible = false }: { forceVisible?: boolean }) {
  const t = useTranslations("common");
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    setIsOffline(!window.navigator.onLine);
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  if (!forceVisible && !isOffline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2 border-b border-amber-700 bg-amber-100 px-4 py-2.5 text-sm font-medium text-amber-950"
    >
      <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="currentColor">
        <path
          fillRule="evenodd"
          d="M8.49 2.92a1.75 1.75 0 013.02 0l6.25 10.75A1.75 1.75 0 0116.25 16.3H3.75a1.75 1.75 0 01-1.51-2.63L8.49 2.92zM10 7a.75.75 0 01.75.75v3.25a.75.75 0 01-1.5 0V7.75A.75.75 0 0110 7zm0 7a1 1 0 100-2 1 1 0 000 2z"
          clipRule="evenodd"
        />
      </svg>
      <span>{t("offlineBanner")}</span>
    </div>
  );
}
