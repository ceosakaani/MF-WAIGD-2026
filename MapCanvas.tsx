"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import {
  CATEGORY_STYLES,
  CITIES,
  CITY_CONFIGS,
  OVERVIEW_VIEW,
  RAIL_CORRIDORS_GEOJSON,
  type City,
} from "@/lib/constants";
import type { ItineraryItemRecord, LocationRecord } from "@/db/store";
import type { CityWeather } from "@/lib/weather";
import { haversineMeters } from "@/lib/dedup";

export type MapViewMode = "Overview" | City;

interface MapCanvasProps {
  locations: LocationRecord[];
  allLocations: LocationRecord[];
  activeView: MapViewMode;
  onSelectView: (view: MapViewMode) => void;
  selectedLocationId: number | null;
  onSelectLocation: (loc: LocationRecord | null) => void;
  activeDayItems: ItineraryItemRecord[];
  activeDay: number;
  weather: Record<City, CityWeather> | null;
  recentlyAddedIds: number[];
}

function getMapStyleUrl(): { url: string; usingMapTiler: boolean } {
  const key = process.env.NEXT_PUBLIC_MAPTILER_TILE_KEY?.trim();
  if (key) {
    return {
      url: `https://api.maptiler.com/maps/streets-v2/style.json?key=${encodeURIComponent(key)}`,
      usingMapTiler: true,
    };
  }
  // Automatic zero-key fallback for instant local rendering before user enters MapTiler key
  return {
    url: "https://tiles.openfreemap.org/styles/liberty",
    usingMapTiler: false,
  };
}

/** Deterministic small visual offset when multiple pins sit within 50m (same building) */
function computeDisplayCoords(
  locations: LocationRecord[]
): Map<number, { lng: number; lat: number }> {
  const out = new Map<number, { lng: number; lat: number }>();
  const groups: LocationRecord[][] = [];

  for (const loc of locations) {
    let placed = false;
    for (const g of groups) {
      if (
        g[0].city === loc.city &&
        haversineMeters(g[0].latitude, g[0].longitude, loc.latitude, loc.longitude) <= 50
      ) {
        g.push(loc);
        placed = true;
        break;
      }
    }
    if (!placed) groups.push([loc]);
  }

  for (const g of groups) {
    if (g.length === 1) {
      out.set(g[0].id, { lng: g[0].longitude, lat: g[0].latitude });
    } else {
      const radiusDeg = 0.00018; // ~18m visual spiderfy offset
      g.forEach((loc, idx) => {
        const angle = (2 * Math.PI * idx) / g.length;
        out.set(loc.id, {
          lng: loc.longitude + Math.cos(angle) * radiusDeg,
          lat: loc.latitude + Math.sin(angle) * radiusDeg,
        });
      });
    }
  }
  return out;
}

export function MapCanvas({
  locations,
  allLocations,
  activeView,
  onSelectView,
  selectedLocationId,
  onSelectLocation,
  activeDayItems,
  activeDay,
  weather,
  recentlyAddedIds,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const hubMarkersRef = useRef<maplibregl.Marker[]>([]);
  const [mapReady, setMapReady] = useState(false);
  const [isZoomedIn, setIsZoomedIn] = useState(false);
  const [dismissKeyBanner, setDismissKeyBanner] = useState(false);

  const styleInfo = useMemo(() => getMapStyleUrl(), []);

  const dayStopIndexMap = useMemo(() => {
    const map = new Map<number, number>();
    activeDayItems.forEach((item, idx) => {
      map.set(item.locationId, idx + 1);
    });
    return map;
  }, [activeDayItems]);

  const recentSet = useMemo(() => new Set(recentlyAddedIds), [recentlyAddedIds]);
  const displayCoords = useMemo(() => computeDisplayCoords(locations), [locations]);

  // Initialize MapLibre instance
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: styleInfo.url,
      center: OVERVIEW_VIEW.center,
      zoom: OVERVIEW_VIEW.zoom,
      maxPitch: 60,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "top-right");
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: "metric" }), "bottom-left");

    map.on("load", () => {
      // Stylized inter-city rail corridors (Tokaido Shinkansen + Kintetsu/JR Nara)
      map.addSource("rail-corridors", {
        type: "geojson",
        data: RAIL_CORRIDORS_GEOJSON,
      });

      map.addLayer({
        id: "rail-corridors-shinkansen",
        type: "line",
        source: "rail-corridors",
        filter: ["==", ["get", "kind"], "shinkansen"],
        paint: {
          "line-color": "#1d4ed8",
          "line-width": 3,
          "line-opacity": 0.45,
          "line-dasharray": [3, 2],
        },
      });

      map.addLayer({
        id: "rail-corridors-regional",
        type: "line",
        source: "rail-corridors",
        filter: ["==", ["get", "kind"], "regional"],
        paint: {
          "line-color": "#047857",
          "line-width": 2.5,
          "line-opacity": 0.45,
          "line-dasharray": [2, 2],
        },
      });

      // Active itinerary day route line
      map.addSource("day-route", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });

      map.addLayer({
        id: "day-route-casing",
        type: "line",
        source: "day-route",
        paint: {
          "line-color": "#ffffff",
          "line-width": 6,
          "line-opacity": 0.85,
        },
      });

      map.addLayer({
        id: "day-route-line",
        type: "line",
        source: "day-route",
        paint: {
          "line-color": "#dc2626",
          "line-width": 3.2,
          "line-opacity": 0.9,
          "line-dasharray": [2, 1.2],
        },
      });

      setMapReady(true);
      setIsZoomedIn(map.getZoom() >= 10.2);
    });

    const handleZoom = () => {
      const zoomed = map.getZoom() >= 10.2;
      setIsZoomedIn((prev) => (prev === zoomed ? prev : zoomed));
    };
    map.on("zoom", handleZoom);

    mapRef.current = map;

    return () => {
      map.off("zoom", handleZoom);
      markersRef.current.forEach((m) => m.remove());
      hubMarkersRef.current.forEach((m) => m.remove());
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [styleInfo.url]);

  // Smooth camera transition when switching between Overview and any of the 4 cities
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (activeView === "Overview") {
      map.flyTo({
        center: OVERVIEW_VIEW.center,
        zoom: OVERVIEW_VIEW.zoom,
        duration: 900,
        essential: true,
      });
    } else {
      const cityLocs = allLocations.filter((l) => l.city === activeView);
      const cfg = CITY_CONFIGS[activeView];
      if (cityLocs.length >= 2) {
        const bounds = new maplibregl.LngLatBounds();
        cityLocs.forEach((l) => bounds.extend([l.longitude, l.latitude]));
        map.fitBounds(bounds, {
          padding: { top: 80, bottom: 80, left: 60, right: 60 },
          maxZoom: Math.max(cfg.zoom, 13.6),
          duration: 950,
        });
      } else {
        map.flyTo({
          center: cfg.center,
          zoom: cfg.zoom,
          duration: 900,
          essential: true,
        });
      }
    }
  }, [activeView, mapReady, allLocations]);

  // Focus selected location when clicked from sidebar
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || selectedLocationId === null) return;
    const loc = allLocations.find((l) => l.id === selectedLocationId);
    if (!loc) return;
    const targetZoom = Math.max(map.getZoom(), 13.8);
    map.flyTo({
      center: [loc.longitude, loc.latitude],
      zoom: targetZoom,
      duration: 750,
      essential: true,
    });
  }, [selectedLocationId, mapReady, allLocations]);

  // Update active day itinerary polyline
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("day-route") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;

    const byId = new Map(allLocations.map((l) => [l.id, l]));
    const coords: [number, number][] = [];
    for (const item of activeDayItems) {
      const loc = byId.get(item.locationId);
      if (loc) coords.push([loc.longitude, loc.latitude]);
    }

    if (coords.length >= 2) {
      src.setData({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { day: activeDay },
            geometry: { type: "LineString", coordinates: coords },
          },
        ],
      });
    } else {
      src.setData({ type: "FeatureCollection", features: [] });
    }
  }, [activeDayItems, activeDay, allLocations, mapReady]);

  // Render 4 clickable City Hub cards ONLY in zoomed-out Overview mode (auto-hides on manual or tab zoom-in)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    hubMarkersRef.current.forEach((m) => m.remove());
    hubMarkersRef.current = [];

    if (activeView !== "Overview" || isZoomedIn) return;

    for (const city of CITIES) {
      const cfg = CITY_CONFIGS[city];
      const count = allLocations.filter((l) => l.city === city).length;
      const w = weather?.[city];

      const el = document.createElement("button");
      el.type = "button";
      el.className =
        "group flex items-center gap-2 rounded-xl bg-white/95 px-2.5 py-1.5 shadow-lg border transition-transform hover:scale-105 cursor-pointer backdrop-blur";
      el.style.borderColor = cfg.accentColor;

      const subtitle = w
        ? `${count} spots · ${w.tempC}°C ${w.label}`
        : `${count} spots · Zoom in →`;

      el.innerHTML = `
        <span class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border-[1.5px] font-serif text-[11px] font-bold leading-none" style="border-color:${cfg.accentColor};color:${cfg.accentColor};background:${cfg.accentColor}12">${cfg.hanko}</span>
        <span class="h-4 w-px bg-slate-200"></span>
        <span class="text-left leading-tight">
          <span class="block text-xs font-bold text-slate-900">${cfg.label}</span>
          <span class="block text-[10px] text-slate-500">${subtitle}</span>
        </span>
      `;

      el.addEventListener("click", (e) => {
        e.stopPropagation();
        onSelectView(city);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: "bottom" })
        .setLngLat(cfg.center)
        .addTo(map);
      hubMarkersRef.current.push(marker);
    }
  }, [activeView, isZoomedIn, allLocations, weather, mapReady, onSelectView]);

  // Render individual location pins
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    for (const loc of locations) {
      const style = CATEGORY_STYLES[loc.category];
      const stopNum = dayStopIndexMap.get(loc.id);
      const isSelected = loc.id === selectedLocationId;
      const isRecent = recentSet.has(loc.id);
      const pos = displayCoords.get(loc.id) ?? { lng: loc.longitude, lat: loc.latitude };

      const el = document.createElement("button");
      el.type = "button";
      el.title = `${loc.name} (${loc.category} · ${loc.city})`;
      el.setAttribute("aria-label", `${loc.name} in ${loc.city}`);

      if (activeView === "Overview" && !isZoomedIn && !isSelected && !stopNum) {
        // Compact crisp dots in regional overview so city hub pills stay uncluttered
        el.className =
          "h-3 w-3 rounded-full border-2 border-white shadow-md transition-transform hover:scale-150 cursor-pointer";
        el.style.backgroundColor = style.color;
      } else {
        const sizeClass = isSelected ? "scale-125 ring-4 ring-slate-900/20 z-30" : "hover:scale-115";
        const pulseRing = isRecent ? "ring-4 ring-emerald-400/70" : "";
        el.className = `relative flex items-center justify-center rounded-full border-2 border-white text-white shadow-md transition-transform cursor-pointer ${sizeClass} ${pulseRing}`;
        el.style.backgroundColor = style.color;
        el.style.width = stopNum ? "28px" : "24px";
        el.style.height = stopNum ? "28px" : "24px";
        el.style.fontSize = "11px";
        el.style.fontWeight = "700";

        if (stopNum) {
          el.textContent = String(stopNum);
        } else {
          el.innerHTML = `<span class="block h-2 w-2 rounded-full bg-white/90"></span>`;
        }
      }

      el.addEventListener("click", (e) => {
        e.stopPropagation();
        onSelectLocation(loc);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([pos.lng, pos.lat])
        .addTo(map);
      markersRef.current.push(marker);
    }
  }, [
    locations,
    activeView,
    isZoomedIn,
    selectedLocationId,
    dayStopIndexMap,
    recentSet,
    displayCoords,
    mapReady,
    onSelectLocation,
  ]);

  return (
    <div className="relative h-full w-full bg-slate-100">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-left floating map status & MapTiler indicator */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-col gap-2">
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-lg bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-md border border-slate-200 backdrop-blur">
          <span
            className={`h-2 w-2 rounded-full ${
              styleInfo.usingMapTiler ? "bg-emerald-500" : "bg-amber-500"
            }`}
          />
          <span>
            {activeView === "Overview"
              ? `Regional Overview · ${locations.length} pins shown`
              : `${activeView} City View · ${locations.length} pins`}
          </span>
          {activeDayItems.length > 0 && (
            <span className="ml-1 rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700 border border-red-200">
              Day {activeDay}: {activeDayItems.length} stops
            </span>
          )}
        </div>

        {!styleInfo.usingMapTiler && !dismissKeyBanner && (
          <div className="pointer-events-auto flex items-center gap-2 rounded-lg bg-amber-50/95 px-3 py-1.5 text-[11px] text-amber-900 shadow border border-amber-200 max-w-md">
            <span>
              Local fallback tiles active. Add{" "}
              <code className="rounded bg-amber-100 px-1 font-mono">
                NEXT_PUBLIC_MAPTILER_TILE_KEY
              </code>{" "}
              in <code className="font-mono">.env.local</code> for MapTiler Free Tier.
            </span>
            <button
              type="button"
              onClick={() => setDismissKeyBanner(true)}
              className="ml-1 text-amber-700 hover:text-amber-950 font-bold"
              aria-label="Dismiss notice"
            >
              ×
            </button>
          </div>
        )}
      </div>

      {/* Bottom-right compact legend */}
      <div className="pointer-events-auto absolute bottom-8 right-3 z-10 hidden sm:flex flex-wrap gap-1.5 rounded-xl bg-white/92 p-2 shadow-md border border-slate-200 backdrop-blur max-w-xs">
        {Object.values(CATEGORY_STYLES).map((s) => (
          <span
            key={s.category}
            className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-700"
          >
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0"
              style={{ backgroundColor: s.color }}
            />
            {s.shortLabel}
          </span>
        ))}
      </div>
    </div>
  );
}
