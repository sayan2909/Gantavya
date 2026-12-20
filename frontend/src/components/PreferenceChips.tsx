"use client";

import { useTranslations } from "next-intl";

export type Preference = "cheapest" | "fastest" | "comfortable";

interface PreferenceChipsProps {
  value: Preference;
  onChange: (next: Preference) => void;
}

const OPTIONS: Array<{ value: Preference; key: "prefCheapest" | "prefFastest" | "prefComfortable" }> =
  [
    { value: "cheapest", key: "prefCheapest" },
    { value: "fastest", key: "prefFastest" },
    { value: "comfortable", key: "prefComfortable" },
  ];

export function PreferenceChips({ value, onChange }: PreferenceChipsProps) {
  const t = useTranslations("search");

  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-semibold text-ink">{t("preferenceLabel")}</legend>
      <div className="flex flex-wrap gap-2">
        {OPTIONS.map((opt) => {
          const checked = value === opt.value;
          return (
            <label
              key={opt.value}
              className={`tap-target flex min-w-[6.25rem] flex-1 cursor-pointer items-center justify-center rounded-xl border px-3 py-2 text-center text-sm font-semibold transition ${
                checked
                  ? "border-[#1a65eb] bg-[#1a65eb] text-white shadow-sm"
                  : "border-slate-200 bg-slate-50 text-ink hover:bg-slate-100"
              }`}
            >
              <input
                type="radio"
                name="preference"
                value={opt.value}
                checked={checked}
                onChange={() => onChange(opt.value)}
                className="sr-only"
              />
              <span>{t(opt.key)}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
