import { useLocale, useTranslations } from "@/i18n/I18nProvider";
import { ButtonSpinner } from "@/components/LoadingUI";
import { useEffect, useId, useRef, useState } from "react";
import { autocompletePlaces, reversePlace, type AutocompleteItem } from "@/lib/api";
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

function parseCoordinates(raw: string): { lat: number; lng: number } | null {
  const match = raw.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
}

function getPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

async function reverseGeocodeBrowser(
  lat: number,
  lng: number,
  lang: "en" | "bn",
): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);
    const res = await fetch(
      `https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&lang=en`,
      { signal: controller.signal },
    );
    window.clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as {
        features?: Array<{ properties?: Record<string, unknown> }>;
      };
      const props = data.features?.[0]?.properties;
      if (props) {
        const parts: string[] = [];
        for (const k of ["name", "street", "locality", "suburb", "district", "city", "town", "state"]) {
          const val = props[k];
          if (typeof val === "string" && val.trim() && !parts.includes(val.trim())) {
            parts.push(val.trim());
          }
        }
        if (parts.length > 0) {
          return parts.slice(0, 2).join(", ");
        }
      }
    }
  } catch {
    // try secondary reverse geocoder
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
        lat,
      )}&longitude=${encodeURIComponent(lng)}&localityLanguage=${lang}`,
      { signal: controller.signal },
    );
    window.clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as {
        locality?: string;
        city?: string;
        principalSubdivision?: string;
      };
      const parts = [data.locality, data.city, data.principalSubdivision]
        .filter((x): x is string => Boolean(x && x.trim()))
        .map((x) => x.trim())
        .filter((val, idx, arr) => arr.indexOf(val) === idx);
      if (parts.length > 0) {
        return parts.slice(0, 2).join(", ");
      }
    }
  } catch {
    // ignore failure
  }
  return null;
}

const RECENT_KEY = "gantavya_recent_places";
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

  const parsedCoords = parseCoordinates(debouncedQuery);
  const hasSelection = Boolean(value);

  useEffect(() => {
    let active = true;
    if (hasSelection || debouncedQuery.length < 2 || parseCoordinates(debouncedQuery) !== null) {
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
  }, [debouncedQuery, hasSelection, locale]);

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

  async function handleGps() {
    setGpsStatus(null);
    setLocating(true);
    const MAX_ACCURACY_METERS = 3000;

    const applyGpsCoords = async (lat: number, lng: number) => {
      const fixedLat = Number(lat.toFixed(6));
      const fixedLng = Number(lng.toFixed(6));
      const resolved = await reversePlace(fixedLat, fixedLng, locale).catch(() => null);
      const generic = new Set(["Current location", "বর্তমান অবস্থান"]);
      let resolvedName = resolved?.name && !generic.has(resolved.name) ? resolved.name : null;
      if (!resolvedName) {
        resolvedName = await reverseGeocodeBrowser(fixedLat, fixedLng, locale);
      }
      const gpsPlace: SelectedPlace = {
        kind: resolved?.stop_id ? "stop" : "gps",
        id: resolved?.stop_id ?? null,
        name: resolvedName || t("myLocationName"),
        name_bn: resolved?.name_bn ?? null,
        lat: fixedLat,
        lng: fixedLng,
        landmark_hint: resolved?.subtitle ?? null,
      };
      onSelect(gpsPlace);
      setQuery(pickStopName(gpsPlace, locale));
      setIsOpen(false);
    };

    try {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        setGpsStatus(t("locationUnsupported"));
        return;
      }

      let pos: GeolocationPosition | null = null;
      try {
        pos = await getPosition({
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 0,
        });
      } catch (err) {
        const geoErr = err as GeolocationPositionError | undefined;
        if (geoErr?.code === 1) {
          setGpsStatus(t("locationDenied"));
          return;
        }
        try {
          pos = await getPosition({
            enableHighAccuracy: false,
            timeout: 10000,
            maximumAge: 0,
          });
        } catch (retryErr) {
          const retryGeoErr = retryErr as GeolocationPositionError | undefined;
          if (retryGeoErr?.code === 1) {
            setGpsStatus(t("locationDenied"));
            return;
          }
        }
      }

      if (!pos || pos.coords.accuracy > MAX_ACCURACY_METERS) {
        onSelect(null);
        setQuery("");
        setGpsStatus(t("locationUnavailable"));
        return;
      }

      await applyGpsCoords(pos.coords.latitude, pos.coords.longitude);
    } finally {
      setLocating(false);
    }
  }

  function handleSelectCoords(coords: { lat: number; lng: number }) {
    const coordPlace: SelectedPlace = {
      kind: "gps",
      id: null,
      name: `${coords.lat}, ${coords.lng}`,
      name_bn: null,
      lat: coords.lat,
      lng: coords.lng,
    };
    onSelect(coordPlace);
    setQuery(coordPlace.name);
    setIsOpen(false);
  }

  const stops = suggestions.filter((s) => s.kind === "stop");
  const places = suggestions.filter((s) => s.kind === "place");
  const showRecent = isOpen && debouncedQuery.length < 2 && recent.length > 0;
  const showAutocomplete = isOpen && (debouncedQuery.length >= 2 || parsedCoords !== null);

  return (
    <div ref={containerRef} className="relative min-w-0 space-y-1.5">
      <div className="flex min-h-[28px] min-w-0 flex-wrap items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">
          {label}
        </label>
        {showGps ? (
          <button
            type="button"
            onClick={handleGps}
            disabled={locating}
            className="inline-flex min-h-[26px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#8a6536]/20 bg-[#f4ece0] px-2.5 py-0.5 text-[11px] font-bold text-[#8a6536] transition hover:border-[#8a6536]/40 hover:bg-[#efe3d2] disabled:opacity-60"
          >
            <svg aria-hidden="true" className="h-3.5 w-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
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
        className="min-h-[46px] w-full min-w-0 rounded-xl border border-stone-200/90 bg-white px-3.5 py-2.5 text-[15px] font-medium text-zinc-900 shadow-[0_1px_2px_rgba(24,24,27,0.03)] transition placeholder:font-normal placeholder:text-zinc-400 focus:border-[#8a6536] focus:outline-none focus:ring-2 focus:ring-[#8a6536]/15 sm:min-h-[48px] sm:text-base"
      />

      {gpsStatus ? (
        <p
          role="alert"
          className="text-[11px] font-medium text-amber-800 lg:absolute lg:left-0 lg:top-full lg:z-10 lg:mt-1.5 lg:whitespace-nowrap lg:rounded-full lg:border lg:border-amber-200 lg:bg-amber-50 lg:px-2.5 lg:py-0.5 lg:shadow-sm"
        >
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
              {parsedCoords ? (
                <button
                  type="button"
                  onClick={() => handleSelectCoords(parsedCoords)}
                  className="flex min-h-[44px] w-full flex-col items-start justify-center rounded-lg px-2.5 py-2 text-left text-sm hover:bg-surface-muted"
                >
                  <span className="font-semibold text-highlight">
                    {t("useCoords", { lat: parsedCoords.lat, lng: parsedCoords.lng })}
                  </span>
                </button>
              ) : isLoading ? (
                <div className="flex items-center gap-2 px-3 py-2.5 text-sm text-ink-muted">
                  <ButtonSpinner tone="dark" />
                  <span className="shimmer-bone h-3.5 w-32 rounded-md" />
                </div>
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
