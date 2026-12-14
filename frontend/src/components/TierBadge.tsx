"use client";

import { useTranslations } from "next-intl";

interface TierBadgeProps {
  tier: 1 | 2 | 3;
}

const TIER_STYLES: Record<1 | 2 | 3, string> = {
  1: "border-emerald-700 bg-emerald-50 text-emerald-900",
  2: "border-amber-700 bg-amber-50 text-amber-900",
  3: "border-slate-600 bg-slate-100 text-slate-900",
};

export function TierBadge({ tier }: TierBadgeProps) {
  const t = useTranslations("tier");

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TIER_STYLES[tier]}`}
    >
      <svg aria-hidden="true" className="h-3.5 w-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
        {tier === 1 ? (
          <path
            fillRule="evenodd"
            d="M9.69 18.93l.31.17.31-.17C10.95 18.58 16 15.69 16 10a6 6 0 10-12 0c0 5.69 5.05 8.58 5.69 8.93zM10 12a2 2 0 100-4 2 2 0 000 4z"
            clipRule="evenodd"
          />
        ) : (
          <path
            fillRule="evenodd"
            d="M3 4.5A1.5 1.5 0 014.5 3h11A1.5 1.5 0 0117 4.5v11a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 013 15.5v-11zm3.75 3a.75.75 0 000 1.5h6.5a.75.75 0 000-1.5h-6.5zm0 3.5a.75.75 0 000 1.5h4.5a.75.75 0 000-1.5h-4.5z"
            clipRule="evenodd"
          />
        )}
      </svg>
      <span>{t(String(tier) as "1" | "2" | "3")}</span>
    </span>
  );
}
