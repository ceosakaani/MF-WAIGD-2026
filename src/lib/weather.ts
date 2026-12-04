import { CITIES, CITY_CONFIGS, type City } from "@/lib/constants";

export interface CityWeather {
  city: City;
  tempC: number;
  precipProb: number;
  weatherCode: number;
  label: string;
  isRainy: boolean;
  fetchedAt: string;
}

interface WeatherCache {
  expiresAt: number;
  data: Record<City, CityWeather>;
}

const globalForWeather = globalThis as unknown as {
  __waigdWeatherCache?: WeatherCache;
};

function describeWmoCode(code: number): { label: string; isRainy: boolean } {
  if (code === 0) return { label: "Clear", isRainy: false };
  if (code <= 3) return { label: "Partly Cloudy", isRainy: false };
  if (code <= 48) return { label: "Foggy", isRainy: false };
  if (code <= 57) return { label: "Drizzle", isRainy: true };
  if (code <= 67) return { label: "Rain", isRainy: true };
  if (code <= 77) return { label: "Snow", isRainy: true };
  if (code <= 82) return { label: "Showers", isRainy: true };
  return { label: "Storms", isRainy: true };
}

/**
 * Fetches current weather for all 4 cities (Kyoto, Osaka, Nagoya, Nara) in a single
 * batched keyless Open-Meteo API request, cached for 15 minutes server-side.
 */
export async function getAllCityWeather(): Promise<Record<City, CityWeather> | null> {
  const now = Date.now();
  const cached = globalForWeather.__waigdWeatherCache;
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const lats = CITIES.map((c) => CITY_CONFIGS[c].center[1]).join(",");
  const lngs = CITIES.map((c) => CITY_CONFIGS[c].center[0]).join(",");
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=temperature_2m,weather_code&hourly=precipitation_probability&forecast_days=1&timezone=Asia%2FTokyo`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return cached?.data ?? null;

    const json = (await res.json()) as Array<{
      current?: { temperature_2m?: number; weather_code?: number };
      hourly?: { precipitation_probability?: number[] };
    }>;

    if (!Array.isArray(json) || json.length !== CITIES.length) {
      return cached?.data ?? null;
    }

    const fetchedAt = new Date().toISOString();
    const out = {} as Record<City, CityWeather>;

    CITIES.forEach((city, idx) => {
      const entry = json[idx];
      const tempC = Math.round(entry.current?.temperature_2m ?? 18);
      const code = entry.current?.weather_code ?? 0;
      const probs = entry.hourly?.precipitation_probability ?? [0];
      const precipProb = Math.max(...probs.slice(0, 6), 0);
      const desc = describeWmoCode(code);
      out[city] = {
        city,
        tempC,
        precipProb,
        weatherCode: code,
        label: desc.label,
        isRainy: desc.isRainy || precipProb >= 55,
        fetchedAt,
      };
    });

    globalForWeather.__waigdWeatherCache = {
      expiresAt: now + 15 * 60 * 1000,
      data: out,
    };
    return out;
  } catch {
    return cached?.data ?? null;
  }
}
