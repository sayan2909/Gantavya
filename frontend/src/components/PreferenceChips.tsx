import { useTranslations } from "@/i18n/I18nProvider";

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
                  ? "border-zinc-900 bg-zinc-900 text-white shadow-sm"
                  : "border-stone-200 bg-[#f6f3ee] text-zinc-700 hover:bg-stone-200/70"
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
