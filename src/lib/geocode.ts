import { CITY_CONFIGS, type City } from "@/lib/constants";
import type { GeocodeResolver } from "./dedup";

interface MapTilerFeature {
  center?: [number, number]; // [lng, lat]
  place_name?: string;
}

interface MapTilerResponse {
  features?: MapTilerFeature[];
}

export function getMapTilerKeyForGeocoding(): string | undefined {
  const dedicated = process.env.MAPTILER_GEOCODE_KEY?.trim();
  if (dedicated) return dedicated;
  const shared = process.env.NEXT_PUBLIC_MAPTILER_TILE_KEY?.trim();
  return shared || undefined;
}

export function createMapTilerGeocoder(requestOrigin?: string): GeocodeResolver | undefined {
  const apiKey = getMapTilerKeyForGeocoding();
  if (!apiKey) return undefined;

  const originHeader = requestOrigin?.trim() || "http://localhost:3000";
  const refererHeader = originHeader.endsWith("/") ? originHeader : `${originHeader}/`;

  return async (name: string, city: City) => {
    const cityCfg = CITY_CONFIGS[city];
    const query = encodeURIComponent(`${name}, ${city}, Japan`);
    const bbox = cityCfg.bbox.join(",");
    const url = `https://api.maptiler.com/geocoding/${query}.json?key=${encodeURIComponent(
      apiKey
    )}&country=jp&bbox=${bbox}&limit=1&language=en`;

    try {
      const res = await fetch(url, {
        headers: {
          Accept: "application/json",
          Origin: originHeader,
          Referer: refererHeader,
        },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as MapTilerResponse;
      const first = data.features?.[0];
      if (!first?.center || first.center.length < 2) return null;
      const [lng, lat] = first.center;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      return { latitude: lat, longitude: lng };
    } catch {
      return null;
    }
  };
}
