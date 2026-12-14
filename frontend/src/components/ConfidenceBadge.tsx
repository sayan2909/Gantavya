"use client";

import { useTranslations } from "next-intl";
import type { Confidence } from "@/lib/api";

interface ConfidenceBadgeProps {
  confidence: Confidence;
  nReports?: number;
  showReportCount?: boolean;
}

const STYLE_BY_CONFIDENCE: Record<Confidence, string> = {
  official: "border-blue-700 bg-blue-50 text-blue-900",
  strong: "border-green-700 bg-green-50 text-green-900",
  good: "border-teal-700 bg-teal-50 text-teal-900",
  early: "border-amber-700 bg-amber-50 text-amber-900",
  unverified: "border-slate-500 bg-slate-100 text-slate-800",
};

function ConfidenceIcon({ confidence }: { confidence: Confidence }) {
  if (confidence === "official") {
    return (
      <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="currentColor">
        <path
          fillRule="evenodd"
          d="M10 1.5l6 2.5v5c0 4.2-2.6 7.9-6 9.5-3.4-1.6-6-5.3-6-9.5V4l6-2.5zm-1 10.6l4.2-4.2-1.1-1.1L9 9.9 7.9 8.8 6.8 9.9 9 12.1z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  if (confidence === "strong" || confidence === "good") {
    return (
      <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="currentColor">
        <path
          fillRule="evenodd"
          d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.7-9.3a.75.75 0 00-1.1-1.02L9.2 11.4 7.4 9.6a.75.75 0 00-1.06 1.06l2.35 2.35a.75.75 0 001.08-.02l3.93-4.29z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  if (confidence === "early") {
    return (
      <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="currentColor">
        <path
          fillRule="evenodd"
          d="M10 18a8 8 0 100-16 8 8 0 000 16zm.75-11.25a.75.75 0 00-1.5 0v3.5a.75.75 0 00.3.6l2.25 1.7a.75.75 0 10.9-1.2l-1.95-1.46V6.75z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M8.49 2.92a1.75 1.75 0 013.02 0l6.25 10.75A1.75 1.75 0 0116.25 16.3H3.75a1.75 1.75 0 01-1.51-2.63L8.49 2.92zM10 7a.75.75 0 01.75.75v3.25a.75.75 0 01-1.5 0V7.75A.75.75 0 0110 7zm0 7a1 1 0 100-2 1 1 0 000 2z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function ConfidenceBadge({
  confidence,
  nReports = 0,
  showReportCount = true,
}: ConfidenceBadgeProps) {
  const t = useTranslations("confidence");
  const countText = t("basedOn", { count: nReports });

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${STYLE_BY_CONFIDENCE[confidence]}`}
    >
      <ConfidenceIcon confidence={confidence} />
      <span>{t(confidence)}</span>
      {showReportCount && confidence !== "official" ? (
        <span className="opacity-85">· {countText}</span>
      ) : null}
    </span>
  );
}
