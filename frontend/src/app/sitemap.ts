import type { MetadataRoute } from "next";
import { getHubs, getRoutePages, getStopsNear } from "@/lib/api";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
  const now = new Date();

  const entries: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${baseUrl}/hubs`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${baseUrl}/contribute`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
    { url: `${baseUrl}/about`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    { url: `${baseUrl}/help`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
  ];

  const [routesRes, hubsRes, nearStopsRes] = await Promise.all([
    getRoutePages(3600).catch(() => ({ route_pages: [] })),
    getHubs("en", 3600).catch(() => ({ hubs: [] })),
    getStopsNear("22.5726,88.3639", 50000, undefined, 3600).catch(() => ({ stops: [] })),
  ]);

  const stopIds = new Set<string>();
  for (const hub of hubsRes.hubs) {
    stopIds.add(hub.id);
  }
  for (const stop of nearStopsRes.stops) {
    stopIds.add(stop.id);
  }

  for (const id of Array.from(stopIds)) {
    entries.push({
      url: `${baseUrl}/stop/${encodeURIComponent(id)}`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.7,
    });
  }

  for (const rp of routesRes.route_pages) {
    entries.push({
      url: `${baseUrl}/route/${encodeURIComponent(rp.slug)}`,
      lastModified: now,
      changeFrequency: "hourly",
      priority: 0.8,
    });
  }

  return entries;
}
