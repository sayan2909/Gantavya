export const LONG_DISTANCE_KM = 60.0;
export const SCHEDULED_MODES = new Set(["metro", "local_train", "train", "tram", "flight"]);

export function uberDeepLink(originLat, originLng, destLat, destLng) {
  return (
    "https://m.uber.com/ul/?action=setPickup" +
    `&pickup[latitude]=${originLat.toFixed(6)}&pickup[longitude]=${originLng.toFixed(6)}` +
    `&dropoff[latitude]=${destLat.toFixed(6)}&dropoff[longitude]=${destLng.toFixed(6)}`
  );
}

export function googleMapsTransitLink(originLat, originLng, destLat, destLng) {
  return (
    "https://www.google.com/maps/dir/?api=1" +
    `&origin=${originLat.toFixed(6)},${originLng.toFixed(6)}` +
    `&destination=${destLat.toFixed(6)},${destLng.toFixed(6)}` +
    "&travelmode=transit"
  );
}

export function olaWebsiteLink() {
  return "https://www.olacabs.com/";
}

export function rapidoWebsiteLink() {
  return "https://www.rapido.bike/";
}

export function irctcWebsiteLink() {
  return "https://www.irctc.co.in/";
}

export function redbusWebsiteLink() {
  return "https://www.redbus.in/";
}

export function buildBookingLinks(
  originLat,
  originLng,
  destLat,
  destLng,
  { modes = null, distanceKm = 0.0 } = {},
) {
  const links = [
    {
      kind: "uber",
      label: "Uber",
      url: uberDeepLink(originLat, originLng, destLat, destLng),
    },
    {
      kind: "ola",
      label: "Ola",
      url: olaWebsiteLink(),
    },
    {
      kind: "rapido",
      label: "Rapido",
      url: rapidoWebsiteLink(),
    },
  ];

  if (modes && modes.some((m) => SCHEDULED_MODES.has(m))) {
    links.push({
      kind: "google_maps",
      label: "Open in Google Maps",
      url: googleMapsTransitLink(originLat, originLng, destLat, destLng),
    });
  }

  if (distanceKm >= LONG_DISTANCE_KM) {
    links.push({ kind: "irctc", label: "IRCTC", url: irctcWebsiteLink() });
    links.push({ kind: "redbus", label: "redBus", url: redbusWebsiteLink() });
  }

  return links;
}
