import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "@/i18n/I18nProvider";
import type { JourneyLeg } from "@/lib/api";
import { env } from "@/lib/env";
import { getDataSaverMode } from "@/lib/offline";

export function MapView({ legs }: { legs: JourneyLeg[] }) {
  const t = useTranslations("journey");
  const containerRef = useRef<HTMLDivElement>(null);
  const [dataSaver, setDataSaver] = useState(false);

  const styleUrl = env.mapStyleUrl;

  useEffect(() => {
    setDataSaver(getDataSaverMode());
    const handler = () => setDataSaver(getDataSaverMode());
    window.addEventListener("gantavya-data-saver-change", handler);
    return () => window.removeEventListener("gantavya-data-saver-change", handler);
  }, []);

  useEffect(() => {
    if (dataSaver || !styleUrl || !containerRef.current || legs.length === 0) {
      return;
    }

    const coords: [number, number][] = [];
    for (const leg of legs) {
      coords.push([leg.from.lng, leg.from.lat]);
    }
    const last = legs[legs.length - 1];
    coords.push([last.to.lng, last.to.lat]);

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: styleUrl,
      center: coords[0],
      zoom: 12,
      attributionControl: false,
    });

    map.on("load", () => {
      map.addSource("route", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: coords,
          },
        },
      });
      map.addLayer({
        id: "route-casing",
        type: "line",
        source: "route",
        paint: {
          "line-color": "#ffffff",
          "line-width": 7,
          "line-opacity": 0.9,
        },
      });
      map.addLayer({
        id: "route-line",
        type: "line",
        source: "route",
        paint: {
          "line-color": "#18181b",
          "line-width": 4,
        },
      });

      const bounds = new maplibregl.LngLatBounds();
      coords.forEach((c, idx) => {
        bounds.extend(c);
        const markerColor = idx === coords.length - 1 ? "#8a6536" : "#18181b";
        new maplibregl.Marker({ color: markerColor }).setLngLat(c).addTo(map);
      });
      map.fitBounds(bounds, { padding: 48, maxZoom: 15 });
    });

    return () => {
      map.remove();
    };
  }, [dataSaver, styleUrl, legs]);

  return (
    <section className="surface-card space-y-3 rounded-[24px] border border-stone-200/80 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#8a6536]">
            {t("mapTitle")}
          </p>
          <h2 className="text-base font-extrabold text-zinc-900">{t("mapTitle")}</h2>
        </div>
        <span className="text-[11px] font-medium text-zinc-500">{t("mapAttribution")}</span>
      </div>

      {dataSaver ? (
        <p className="rounded-2xl bg-[#f6f3ee] px-4 py-6 text-sm text-zinc-600">
          {t("mapDisabledDataSaver")}
        </p>
      ) : !styleUrl ? (
        <p className="rounded-2xl bg-[#f6f3ee] px-4 py-6 text-sm text-zinc-600">
          {t("mapNoStyle")}
        </p>
      ) : (
        <div
          ref={containerRef}
          className="h-72 w-full overflow-hidden rounded-2xl border border-stone-200 sm:h-80"
        />
      )}
    </section>
  );
}

export default MapView;
