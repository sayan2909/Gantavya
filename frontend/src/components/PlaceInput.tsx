"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { autocompletePlaces, type AutocompleteItem } from "@/lib/api";
import { pickStopName } from "@/lib/format";

export interface SelectedPlace {
  kind: "stop" | "place" | "gps";
  id: string | null;
  name: string;
  name_bn: string | null;
  lat: number;
  lng: number;
  landmark_hint?: string | null;
}

const RECENT_KEY = "raasta_recent_places";
const MAX_RECENT = 6;

function readRecentPlaces(): SelectedPlace[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_RECENT) as SelectedPlace[];
  } catch {
    return [];
  }
}

export function saveRecentPlace(place: SelectedPlace): void {
  if (typeof window === "undefined" || place.kind === "gps") return;
  try {
    const existing = readRecentPlaces().filter(
      (item) => !(item.name === place.name && item.lat === place.lat && item.lng === place.lng),
    );
    const updated = [place, ...existing].slice(0, MAX_RECENT);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors
  }
}

interface PlaceInputProps {
  label: string;
  placeholder: string;
  value: SelectedPlace | null;
  onSelect: (place: SelectedPlace | null) => void;
  showGps?: boolean;
}

export function PlaceInput({
  label,
  placeholder,
  value,
  onSelect,
  showGps = false,
}: PlaceInputProps) {
  const inputId = useId();
  const listId = useId();
  const locale = useLocale() as "en" | "bn";
  const t = useTranslations("search");

  const [query, setQuery] = useState(value ? pickStopName(value, locale) : "");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [suggestions, setSuggestions] = useState<AutocompleteItem[]>([]);
  const [recent, setRecent] = useState<SelectedPlace[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(value ? pickStopName(value, locale) : "");
  }, [value, locale]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    if (debouncedQuery.length < 2) {
      setSuggestions([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    autocompletePlaces(debouncedQuery, locale)
      .then((res) => {
        if (active) setSuggestions(res.results);
      })
      .catch(() => {
        if (active) setSuggestions([]);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [debouncedQuery, locale]);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  function handleSelectItem(item: AutocompleteItem) {
    const chosen: SelectedPlace = {
      kind: item.kind,
      id: item.id,
      name: item.name,
      name_bn: item.name_bn,
      lat: item.lat,
      lng: item.lng,
      landmark_hint: item.landmark_hint ?? null,
    };
    saveRecentPlace(chosen);
    onSelect(chosen);
    setQuery(pickStopName(chosen, locale));
    setIsOpen(false);
  }

  function handleSelectRecent(item: SelectedPlace) {
    saveRecentPlace(item);
    onSelect(item);
    setQuery(pickStopName(item, locale));
    setIsOpen(false);
  }

  function handleGps() {
    setGpsStatus(null);
    if (!navigator.geolocation) {
      setGpsStatus(t("locationUnsupported"));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const gpsPlace: SelectedPlace = {
          kind: "gps",
          id: null,
          name: t("myLocationName"),
          name_bn: null,
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        onSelect(gpsPlace);
        setQuery(gpsPlace.name);
        setIsOpen(false);
        setLocating(false);
      },
      () => {
        setGpsStatus(t("locationDenied"));
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  const stops = suggestions.filter((s) => s.kind === "stop");
  const places = suggestions.filter((s) => s.kind === "place");
  const showRecent = isOpen && debouncedQuery.length < 2 && recent.length > 0;
  const showAutocomplete = isOpen && debouncedQuery.length >= 2;

  return (
    <div ref={containerRef} className="relative space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-sm font-semibold text-ink">
          {label}
        </label>
        {showGps ? (
          <button
            type="button"
            onClick={handleGps}
            disabled={locating}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-brand hover:bg-surface-muted disabled:opacity-60"
          >
            <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M10 2a.75.75 0 01.75.75v1.3a6 6 0 015.2 5.2h1.3a.75.75 0 010 1.5h-1.3a6 6 0 01-5.2 5.2v1.3a.75.75 0 01-1.5 0v-1.3a6 6 0 01-5.2-5.2h-1.3a.75.75 0 010-1.5h1.3a6 6 0 015.2-5.2v-1.3A.75.75 0 0110 2zm0 4.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7z"
                clipRule="evenodd"
              />
            </svg>
            <span>{locating ? t("locating") : t("useMyLocation")}</span>
          </button>
        ) : null}
      </div>

      <input
        id={inputId}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        value={query}
        placeholder={placeholder}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-expanded={showRecent || showAutocomplete}
        aria-controls={listId}
        onFocus={() => {
          setRecent(readRecentPlaces());
          setIsOpen(true);
        }}
        onChange={(e) => {
          const next = e.target.value;
          setQuery(next);
          if (value) onSelect(null);
          setIsOpen(true);
        }}
        className="min-h-[48px] w-full rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2.5 text-base text-ink transition placeholder:text-ink-muted focus:border-highlight focus:bg-surface"
      />

      {gpsStatus ? (
        <p role="alert" className="text-xs font-medium text-amber-800">
          {gpsStatus}
        </p>
      ) : null}

      {showRecent || showAutocomplete ? (
        <div
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-border bg-surface p-1.5 shadow-lg"
        >
          {showRecent ? (
            <div>
              <p className="px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                {t("recentHeading")}
              </p>
              {recent.map((item) => (
                <button
                  key={`rec-${item.name}-${item.lat}-${item.lng}`}
                  type="button"
                  onClick={() => handleSelectRecent(item)}
                  className="flex min-h-[44px] w-full flex-col items-start justify-center rounded-lg px-2.5 py-2 text-left text-sm hover:bg-surface-muted"
                >
                  <span className="font-medium text-ink">{pickStopName(item, locale)}</span>
                  {item.landmark_hint ? (
                    <span className="text-xs text-ink-muted">{item.landmark_hint}</span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}

          {showAutocomplete ? (
            <>
              {isLoading ? (
                <p className="px-3 py-2 text-sm text-ink-muted">...</p>
              ) : suggestions.length === 0 ? (
                <p className="px-3 py-2 text-sm text-ink-muted">{t("noSuggestions")}</p>
              ) : (
                <>
                  {stops.length > 0 ? (
                    <div>
                      <p className="px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        {t("stopsGroup")}
                      </p>
                      {stops.map((item) => (
                        <button
                          key={`stop-${item.id ?? item.name}-${item.lat}`}
                          type="button"
                          onClick={() => handleSelectItem(item)}
                          className="flex min-h-[44px] w-full flex-col items-start justify-center rounded-lg px-2.5 py-2 text-left text-sm hover:bg-surface-muted"
                        >
                          <span className="font-semibold text-ink">
                            {pickStopName(item, locale)}
                          </span>
                          {item.landmark_hint ? (
                            <span className="text-xs text-ink-muted">{item.landmark_hint}</span>
                          ) : null}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {places.length > 0 ? (
                    <div>
                      <p className="px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        {t("placesGroup")}
                      </p>
                      {places.map((item) => (
                        <button
                          key={`place-${item.name}-${item.lat}-${item.lng}`}
                          type="button"
                          onClick={() => handleSelectItem(item)}
                          className="flex min-h-[44px] w-full flex-col items-start justify-center rounded-lg px-2.5 py-2 text-left text-sm hover:bg-surface-muted"
                        >
                          <span className="font-medium text-ink">{item.name}</span>
                          {item.subtitle ? (
                            <span className="text-xs text-ink-muted">{item.subtitle}</span>
                          ) : null}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </>
              )}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
