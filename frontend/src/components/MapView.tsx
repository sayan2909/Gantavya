"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl from "maplibre-gl";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type { JourneyLeg } from "@/lib/api";
import { getDataSaverMode } from "@/lib/offline";

export function MapView({ legs }: { legs: JourneyLeg[] }) {
  const t = useTranslations("journey");
  const containerRef = useRef<HTMLDivElement>(null);
  const [dataSaver, setDataSaver] = useState(false);

  const styleUrl = process.env.NEXT_PUBLIC_MAP_STYLE_URL || "";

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
        id: "route-line",
        type: "line",
        source: "route",
        paint: {
          "line-color": "#0f4c81",
          "line-width": 4,
        },
      });

      const bounds = new maplibregl.LngLatBounds();
      for (const c of coords) {
        bounds.extend(c);
        new maplibregl.Marker({ color: "#0f4c81" }).setLngLat(c).addTo(map);
      }
      map.fitBounds(bounds, { padding: 36, maxZoom: 15 });
    });

    return () => {
      map.remove();
    };
  }, [dataSaver, styleUrl, legs]);

  return (
    <section className="space-y-2 rounded-2xl border border-border bg-surface p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-ink">{t("mapTitle")}</h2>
        <span className="text-xs text-ink-muted">{t("mapAttribution")}</span>
      </div>

      {dataSaver ? (
        <p className="rounded-xl bg-surface-muted px-3 py-4 text-sm text-ink-muted">
          {t("mapDisabledDataSaver")}
        </p>
      ) : !styleUrl ? (
        <p className="rounded-xl bg-surface-muted px-3 py-4 text-sm text-ink-muted">
          {t("mapNoStyle")}
        </p>
      ) : (
        <div
          ref={containerRef}
          className="h-64 w-full overflow-hidden rounded-xl border border-border"
        />
      )}
    </section>
  );
}

export default MapView;
