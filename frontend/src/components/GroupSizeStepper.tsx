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
    <div className="space-y-1.5">
      <span className="block text-sm font-semibold text-ink">{t("groupSizeLabel")}</span>
      <div className="flex min-h-[48px] items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted/50 px-2.5 py-1">
        <button
          type="button"
          onClick={() => onChange((value > 1 ? value - 1 : 1) as GroupSize)}
          disabled={value <= 1}
          aria-label={t("decreaseGroup")}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-base font-bold text-ink transition hover:bg-surface-muted disabled:opacity-40"
        >
          −
        </button>
        <span aria-live="polite" className="min-w-[2ch] text-center text-base font-bold tabular-nums text-ink">
          {value}
        </span>
        <button
          type="button"
          onClick={() => onChange((value < 4 ? value + 1 : 4) as GroupSize)}
          disabled={value >= 4}
          aria-label={t("increaseGroup")}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-base font-bold text-ink transition hover:bg-surface-muted disabled:opacity-40"
        >
          +
        </button>
      </div>
    </div>
  );
}
