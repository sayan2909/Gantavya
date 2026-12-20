"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { getDataSaverMode, setDataSaverMode } from "@/lib/offline";

export function DataSaverToggle() {
  const t = useTranslations("pwa");
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    setEnabled(getDataSaverMode());
    const sync = () => setEnabled(getDataSaverMode());
    window.addEventListener("gantavya-data-saver-change", sync);
    return () => window.removeEventListener("gantavya-data-saver-change", sync);
  }, []);

  function handleToggle() {
    const next = !enabled;
    setDataSaverMode(next);
    setEnabled(next);
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={handleToggle}
      title={t("dataSaverHint")}
      className={`tap-target inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
        enabled
          ? "border-amber-700 bg-amber-100 text-amber-950"
          : "border-border bg-surface text-ink hover:bg-surface-muted"
      }`}
    >
      <span>{enabled ? t("dataSaverOn") : t("dataSaverOff")}</span>
    </button>
  );
}
