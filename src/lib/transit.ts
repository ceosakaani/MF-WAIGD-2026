import { INTERCITY_TRANSIT_MINUTES, type City } from "@/lib/constants";
import { haversineMeters } from "@/lib/dedup";

export interface TransitEstimate {
  distanceKm: number;
  minutes: number;
  label: string;
  isInterCity: boolean;
}

export function estimateTransit(
  from: { city: City; latitude: number; longitude: number },
  to: { city: City; latitude: number; longitude: number }
): TransitEstimate {
  const meters = haversineMeters(from.latitude, from.longitude, to.latitude, to.longitude);
  const distanceKm = Number((meters / 1000).toFixed(1));

  if (from.city !== to.city) {
    const key = `${from.city}->${to.city}`;
    const rail = INTERCITY_TRANSIT_MINUTES[key];
    if (rail) {
      return {
        distanceKm,
        minutes: rail.minutes,
        label: rail.mode,
        isInterCity: true,
      };
    }
  }

  if (meters <= 1100) {
    const mins = Math.max(2, Math.round(meters / 75));
    return {
      distanceKm,
      minutes: mins,
      label: `${mins} min walk (${Math.round(meters)} m)`,
      isInterCity: false,
    };
  }

  // Intra-city transit estimate (~22 km/h effective subway/bus + station walk)
  const mins = Math.max(8, Math.round((distanceKm / 22) * 60 + 6));
  return {
    distanceKm,
    minutes: mins,
    label: `~${mins} min transit (${distanceKm} km)`,
    isInterCity: false,
  };
}

export function getJapanTimeParts(date = new Date()): {
  timeText: string;
  dayOfWeek: string;
  hour: number;
} {
  const timeText = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);

  const dayOfWeek = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    weekday: "short",
  }).format(date);

  const hour = Number(timeText.split(":")[0] ?? 12);
  return { timeText, dayOfWeek, hour };
}

export function getGoogleMapsUrl(loc: {
  name: string;
  city: string;
  latitude: number;
  longitude: number;
}): string {
  const q = encodeURIComponent(`${loc.name}, ${loc.city}, Japan`);
  return `https://www.google.com/maps/search/?api=1&query=${loc.latitude},${loc.longitude}&query_place_id=${q}`;
}

export function getGoogleMapsDirectionsUrl(loc: {
  latitude: number;
  longitude: number;
}): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${loc.latitude},${loc.longitude}&travelmode=transit`;
}
