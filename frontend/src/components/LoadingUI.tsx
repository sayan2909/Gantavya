interface TransitLoaderProps {
  label?: string;
  compact?: boolean;
}

/**
 * Signature Gantavya transit route loader matching the warm stone, charcoal & bronze palette.
 */
export function TransitLoader({ label, compact = false }: TransitLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-3 ${
        compact ? "px-1 py-0.5" : "rounded-full border border-stone-200/90 bg-white/90 px-4 py-2 shadow-sm backdrop-blur-sm"
      }`}
    >
      <div
        aria-hidden="true"
        className={`relative flex items-center ${compact ? "w-14" : "w-20"}`}
      >
        <span className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-zinc-900 bg-white" />
        <div className="relative mx-0.5 h-5 flex-1 overflow-visible">
          <svg
            viewBox="0 0 80 20"
            preserveAspectRatio="none"
            className="h-full w-full overflow-visible"
          >
            <path
              d="M 0 14 Q 40 2 80 14"
              fill="none"
              stroke="#d6cfc3"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M 0 14 Q 40 2 80 14"
              fill="none"
              stroke="#8a6536"
              strokeWidth="2"
              strokeLinecap="round"
              className="transit-track-arc"
            />
          </svg>
          <span className="transit-runner" />
        </div>
        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#8a6536] ring-2 ring-[#8a6536]/20" />
      </div>

      {label ? (
        <span className="text-xs font-semibold tracking-wide text-zinc-700 sm:text-sm">
          {label}
        </span>
      ) : (
        <span className="sr-only">Loading</span>
      )}
    </div>
  );
}

/**
 * Crisp circular ring spinner for buttons and dropdown rows.
 */
export function ButtonSpinner({ tone = "light" }: { tone?: "light" | "dark" }) {
  return (
    <span
      aria-hidden="true"
      className={`gantavya-spinner ${
        tone === "dark"
          ? "border-zinc-300 border-t-zinc-900"
          : "border-white/30 border-t-white"
      }`}
    />
  );
}

export function ShimmerBlock({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`shimmer-bone ${className}`} />;
}

export function JourneyListSkeleton({
  count = 3,
  label,
}: {
  count?: number;
  label?: string;
}) {
  return (
    <div aria-busy="true" className="space-y-4">
      {label ? (
        <div className="flex items-center justify-between">
          <TransitLoader label={label} />
        </div>
      ) : null}
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="overflow-hidden rounded-[24px] border border-stone-200/80 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex items-center gap-2">
                <ShimmerBlock className="h-5 w-20 rounded-full" />
                <ShimmerBlock className="h-5 w-24 rounded-full" />
              </div>
              <div className="flex items-center gap-2.5 pt-1">
                <ShimmerBlock className="h-7 w-7 rounded-full" />
                <ShimmerBlock className="h-2.5 w-10 rounded-full" />
                <ShimmerBlock className="h-7 w-7 rounded-full" />
                <ShimmerBlock className="h-2.5 w-12 rounded-full" />
                <ShimmerBlock className="h-4 w-32 rounded-lg" />
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <ShimmerBlock className="h-3.5 w-24 rounded-md" />
                <ShimmerBlock className="h-3.5 w-16 rounded-md" />
                <ShimmerBlock className="h-3.5 w-20 rounded-md" />
              </div>
            </div>

            <div className="flex flex-col items-end gap-2">
              <ShimmerBlock className="h-7 w-24 rounded-xl" />
              <ShimmerBlock className="h-3.5 w-16 rounded-md" />
              <ShimmerBlock className="mt-1 h-9 w-28 rounded-full" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function HubsGridSkeleton({
  count = 8,
  label,
}: {
  count?: number;
  label?: string;
}) {
  return (
    <div aria-busy="true" className="space-y-4">
      {label ? <TransitLoader label={label} /> : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: count }).map((_, idx) => (
          <div
            key={idx}
            className="overflow-hidden rounded-[24px] border border-white/80 bg-white shadow-sm"
          >
            <ShimmerBlock className="aspect-[16/10] w-full rounded-none" />
            <div className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <ShimmerBlock className="h-5 w-3/4 rounded-lg" />
                <ShimmerBlock className="h-5 w-14 rounded-full" />
              </div>
              <div className="space-y-1.5">
                <ShimmerBlock className="h-3 w-full rounded-md" />
                <ShimmerBlock className="h-3 w-2/3 rounded-md" />
              </div>
              <div className="flex items-center justify-between border-t border-stone-100 pt-3">
                <ShimmerBlock className="h-4 w-20 rounded-md" />
                <ShimmerBlock className="h-8 w-8 rounded-full" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DetailPageSkeleton({ label }: { label?: string }) {
  return (
    <div aria-busy="true" className="space-y-6">
      {label ? (
        <div className="flex items-center">
          <TransitLoader label={label} />
        </div>
      ) : null}

      {/* Framed scenic hero banner skeleton */}
      <div className="overflow-hidden rounded-[28px] border border-white/80 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-3">
            <ShimmerBlock className="h-4 w-24 rounded-full" />
            <ShimmerBlock className="h-8 w-64 rounded-xl sm:w-80" />
            <ShimmerBlock className="h-4 w-48 rounded-lg" />
          </div>
          <div className="flex gap-2">
            <ShimmerBlock className="h-9 w-24 rounded-full" />
            <ShimmerBlock className="h-9 w-24 rounded-full" />
          </div>
        </div>
      </div>

      {/* Two-column editorial layout skeleton */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-[24px] border border-stone-200/80 bg-white p-5 shadow-sm">
            <ShimmerBlock className="h-5 w-36 rounded-lg" />
            <div className="mt-4 grid grid-cols-2 gap-3">
              <ShimmerBlock className="h-20 rounded-2xl" />
              <ShimmerBlock className="h-20 rounded-2xl" />
            </div>
            <ShimmerBlock className="mt-4 h-10 w-full rounded-xl" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <ShimmerBlock className="h-12 rounded-full" />
            <ShimmerBlock className="h-12 rounded-full" />
          </div>
        </div>

        <div className="space-y-4 lg:col-span-7">
          <MapLoadingPlaceholder />
          <div className="space-y-3 rounded-[24px] border border-stone-200/80 bg-white p-5 shadow-sm">
            <ShimmerBlock className="h-5 w-32 rounded-lg" />
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-start gap-3 py-1">
                <ShimmerBlock className="h-7 w-7 shrink-0 rounded-full" />
                <div className="flex-1 space-y-2">
                  <ShimmerBlock className="h-4 w-3/5 rounded-lg" />
                  <ShimmerBlock className="h-3 w-4/5 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function MapLoadingPlaceholder() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="map-grid-shimmer relative flex h-72 items-center justify-center overflow-hidden rounded-[24px] border border-stone-200/80 sm:h-80"
    >
      <div className="relative z-10">
        <TransitLoader label="Loading map…" />
      </div>
    </div>
  );
}

export function InlineRouteSkeleton({ label }: { label?: string }) {
  return (
    <div aria-busy="true" className="space-y-2 pt-1">
      {label ? <TransitLoader compact label={label} /> : null}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {[1, 2, 3, 4].map((i) => (
          <ShimmerBlock key={i} className="h-11 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}
