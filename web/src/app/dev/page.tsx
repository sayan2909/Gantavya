import { NextIntlClientProvider } from "next-intl";
import { ConfidenceBadge } from "@/components/ConfidenceBadge";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { OfflineBanner } from "@/components/OfflineBanner";
import { TierBadge } from "@/components/TierBadge";
import { divideForGroup, formatFareRange, formatRupees } from "@/lib/format";
import bnMessages from "@/messages/bn.json";
import enMessages from "@/messages/en.json";

function FoundationShowcase({
  locale,
  messages,
}: {
  locale: "en" | "bn";
  messages: typeof enMessages;
}) {
  const range = formatFareRange(15, 25);
  const perVehicle = 120;
  const perPersonAt3 = divideForGroup(perVehicle, "per_vehicle", 3) ?? 40;

  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <section className="space-y-4 rounded-xl border border-border bg-surface p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-ink">{messages.app.name}</h2>
            <p className="text-sm text-ink-muted">{messages.app.tagline}</p>
          </div>
          <LanguageSwitcher />
        </div>

        <div className="flex flex-wrap gap-2">
          <ConfidenceBadge confidence="official" showReportCount={false} />
          <ConfidenceBadge confidence="strong" nReports={8} />
          <ConfidenceBadge confidence="good" nReports={4} />
          <ConfidenceBadge confidence="early" nReports={2} />
          <ConfidenceBadge confidence="unverified" nReports={0} />
        </div>

        <div className="flex flex-wrap gap-2">
          <TierBadge tier={1} />
          <TierBadge tier={2} />
          <TierBadge tier={3} />
        </div>

        <div className="rounded-lg bg-surface-muted p-3 text-sm">
          <p className="font-semibold text-ink">{messages.dev.fareSample}</p>
          <p className="mt-1 text-ink">
            {messages.common.approx.replace("{amount}", formatRupees(20))} (
            {range ? `${range.low} – ${range.high}` : ""}) · {messages.common.perPerson}
          </p>
          <p className="mt-1 text-ink-muted">
            {formatRupees(perVehicle)} {messages.common.perVehicle} ·{" "}
            {messages.common.perPersonAtGroup
              .replace("{amount}", formatRupees(perPersonAt3))
              .replace("{count}", "3")}
          </p>
        </div>

        <div className="overflow-hidden rounded-lg border border-amber-300">
          <OfflineBanner forceVisible />
        </div>
      </section>
    </NextIntlClientProvider>
  );
}

export default function DevFoundationPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 p-4 sm:p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-ink">
          {enMessages.dev.title} / {bnMessages.dev.title}
        </h1>
      </header>

      <FoundationShowcase locale="en" messages={enMessages} />
      <FoundationShowcase locale="bn" messages={bnMessages} />
    </main>
  );
}
