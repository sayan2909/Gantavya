import { useTranslations } from "@/i18n/I18nProvider";

export type GroupSize = 1 | 2 | 3 | 4;

interface GroupSizeStepperProps {
  value: GroupSize;
  onChange: (next: GroupSize) => void;
}

export function GroupSizeStepper({ value, onChange }: GroupSizeStepperProps) {
  const t = useTranslations("search");

  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex min-h-[28px] items-center">
        <span className="block text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">
          {t("groupSizeLabel")}
        </span>
      </div>
      <div className="flex min-h-[46px] items-center justify-between gap-2 rounded-xl border border-stone-200/90 bg-white px-2 py-1 shadow-[0_1px_2px_rgba(24,24,27,0.03)] sm:min-h-[48px]">
        <button
          type="button"
          onClick={() => onChange((value > 1 ? value - 1 : 1) as GroupSize)}
          disabled={value <= 1}
          aria-label={t("decreaseGroup")}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stone-200/90 bg-white text-base font-bold text-zinc-900 shadow-sm transition hover:border-zinc-400 hover:bg-stone-50 disabled:opacity-35"
        >
          −
        </button>
        <span aria-live="polite" className="min-w-[2ch] text-center text-base font-extrabold tabular-nums text-zinc-900">
          {value}
        </span>
        <button
          type="button"
          onClick={() => onChange((value < 4 ? value + 1 : 4) as GroupSize)}
          disabled={value >= 4}
          aria-label={t("increaseGroup")}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stone-200/90 bg-white text-base font-bold text-zinc-900 shadow-sm transition hover:border-zinc-400 hover:bg-stone-50 disabled:opacity-35"
        >
          +
        </button>
      </div>
    </div>
  );
}
