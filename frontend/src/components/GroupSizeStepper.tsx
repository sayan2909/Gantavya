"use client";

import { useTranslations } from "next-intl";

export type GroupSize = 1 | 2 | 3 | 4;

interface GroupSizeStepperProps {
  value: GroupSize;
  onChange: (next: GroupSize) => void;
}

export function GroupSizeStepper({ value, onChange }: GroupSizeStepperProps) {
  const t = useTranslations("search");

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/40 px-3.5 py-2">
      <span className="text-sm font-semibold text-ink">{t("groupSizeLabel")}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange((value > 1 ? value - 1 : 1) as GroupSize)}
          disabled={value <= 1}
          aria-label={t("decreaseGroup")}
          className="tap-target inline-flex items-center justify-center rounded-lg border border-border bg-surface-muted text-lg font-bold text-ink disabled:opacity-40"
        >
          −
        </button>
        <span aria-live="polite" className="min-w-[2ch] text-center text-base font-bold text-ink">
          {value}
        </span>
        <button
          type="button"
          onClick={() => onChange((value < 4 ? value + 1 : 4) as GroupSize)}
          disabled={value >= 4}
          aria-label={t("increaseGroup")}
          className="tap-target inline-flex items-center justify-center rounded-lg border border-border bg-surface-muted text-lg font-bold text-ink disabled:opacity-40"
        >
          +
        </button>
      </div>
    </div>
  );
}
