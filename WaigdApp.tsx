"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CloudRain,
  Download,
  Globe2,
  List,
  Map as MapIcon,
  Radio,
  Sun,
  Upload,
} from "lucide-react";
import { CITIES, CITY_CONFIGS, type Category, type City } from "@/lib/constants";
import type { ItineraryItemRecord, LocationRecord } from "@/db/store";
import type { CityWeather } from "@/lib/weather";
import { getJapanTimeParts } from "@/lib/transit";
import { MapCanvas, type MapViewMode } from "./MapCanvas";
import { ItineraryPanel } from "./ItineraryPanel";
import { UploadModal } from "./UploadModal";
import { LocationDetailCard } from "./LocationDetailCard";

interface WaigdAppProps {
  initialLocations: LocationRecord[];
  initialItinerary: ItineraryItemRecord[];
  initialStorageMode: "postgres" | "local-file";
}

export function WaigdApp({
  initialLocations,
  initialItinerary,
  initialStorageMode,
}: WaigdAppProps) {
  const [locations, setLocations] = useState<LocationRecord[]>(initialLocations);
  const [itinerary, setItinerary] = useState<ItineraryItemRecord[]>(initialItinerary);
  const [activeView, setActiveView] = useState<MapViewMode>("Overview");
  const [selectedCategories, setSelectedCategories] = useState<Set<Category>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedLocationId, setSelectedLocationId] = useState<number | null>(null);
  const [activeDay, setActiveDay] = useState<number>(1);
  const [extraDays, setExtraDays] = useState<number>(5);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [weather, setWeather] = useState<Record<City, CityWeather> | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);
  const [jstClock, setJstClock] = useState(() => getJapanTimeParts());
  const [recentlyAddedIds, setRecentlyAddedIds] = useState<number[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<"map" | "panel">("map");

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4500);
  }, []);

  // Live JST clock tick
  useEffect(() => {
    const id = setInterval(() => setJstClock(getJapanTimeParts()), 30000);
    return () => clearInterval(id);
  }, []);

  // Fetch server-cached 4-city Open-Meteo weather
  useEffect(() => {
    fetch("/api/weather")
      .then((r) => r.json())
      .then((data) => {
        if (data?.weather) setWeather(data.weather);
      })
      .catch(() => {
        // Weather is optional; fail silently
      });
  }, []);

  // Live SSE sync across devices / tabs
  useEffect(() => {
    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      es = new EventSource("/api/events");
      es.onopen = () => setLiveConnected(true);
      es.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === "locations_added" && Array.isArray(msg.payload?.added)) {
            const added = msg.payload.added as LocationRecord[];
            setLocations((prev) => {
              const existingIds = new Set(prev.map((l) => l.id));
              const fresh = added.filter((a) => !existingIds.has(a.id));
              return fresh.length > 0 ? [...prev, ...fresh] : prev;
            });
            setRecentlyAddedIds(added.map((a) => a.id));
            showToast(`Live update: +${added.length} new location(s) added`);
          } else if (msg.type === "itinerary_updated" && Array.isArray(msg.payload?.items)) {
            setItinerary(msg.payload.items as ItineraryItemRecord[]);
          }
        } catch {
          // Ignore malformed event
        }
      };
      es.onerror = () => {
        setLiveConnected(false);
        es?.close();
        retryTimer = setTimeout(connect, 4000);
      };
    };

    connect();
    return () => {
      if (retryTimer) clearTimeout(retryTimer);
      es?.close();
    };
  }, [showToast]);

  const totalDays = useMemo(() => {
    const maxInData = itinerary.reduce((max, i) => Math.max(max, i.dayNumber), 1);
    return Math.max(extraDays, maxInData);
  }, [itinerary, extraDays]);

  const activeDayItems = useMemo(
    () =>
      itinerary
        .filter((i) => i.dayNumber === activeDay)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [itinerary, activeDay]
  );

  const filteredLocations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return locations.filter((loc) => {
      if (activeView !== "Overview" && loc.city !== activeView) return false;
      if (selectedCategories.size > 0 && !selectedCategories.has(loc.category)) return false;
      if (q) {
        const hay = `${loc.name} ${loc.city} ${loc.category} ${loc.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [locations, activeView, selectedCategories, searchQuery]);

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === selectedLocationId) ?? null,
    [locations, selectedLocationId]
  );

  const persistItinerary = useCallback(
    async (nextItems: ItineraryItemRecord[]) => {
      setItinerary(nextItems);
      try {
        await fetch("/api/itinerary", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tripSlug: "default",
            items: nextItems.map((i) => ({
              locationId: i.locationId,
              dayNumber: i.dayNumber,
              sortOrder: i.sortOrder,
              plannedTime: i.plannedTime,
              note: i.note,
              visited: i.visited,
            })),
          }),
        });
      } catch {
        showToast("Could not sync itinerary change to server.");
      }
    },
    [showToast]
  );

  const handleAddLocationToDay = useCallback(
    (loc: LocationRecord) => {
      const existsInDay = itinerary.some(
        (i) => i.dayNumber === activeDay && i.locationId === loc.id
      );
      if (existsInDay) return;

      const dayCount = itinerary.filter((i) => i.dayNumber === activeDay).length;
      const newItem: ItineraryItemRecord = {
        id: Date.now(),
        tripSlug: "default",
        locationId: loc.id,
        dayNumber: activeDay,
        sortOrder: dayCount,
        plannedTime: "10:00",
        note: null,
        visited: false,
        updatedAt: new Date().toISOString(),
      };
      void persistItinerary([...itinerary, newItem]);
      showToast(`Added "${loc.name}" to Day ${activeDay}`);
    },
    [itinerary, activeDay, persistItinerary, showToast]
  );

  const handleRemoveLocationFromDay = useCallback(
    (locId: number) => {
      const remaining = itinerary
        .filter((i) => !(i.dayNumber === activeDay && i.locationId === locId))
        .map((i) => i);
      // Re-index sortOrder within activeDay
      let order = 0;
      const normalized = remaining.map((i) =>
        i.dayNumber === activeDay ? { ...i, sortOrder: order++ } : i
      );
      void persistItinerary(normalized);
    },
    [itinerary, activeDay, persistItinerary]
  );

  const handleReorderActiveDay = useCallback(
    (orderedLocIds: number[]) => {
      const otherDays = itinerary.filter((i) => i.dayNumber !== activeDay);
      const dayMap = new Map(
        itinerary.filter((i) => i.dayNumber === activeDay).map((i) => [i.locationId, i])
      );
      const reordered = orderedLocIds
        .map((locId, idx) => {
          const item = dayMap.get(locId);
          return item ? { ...item, sortOrder: idx } : null;
        })
        .filter((x): x is ItineraryItemRecord => x !== null);
      void persistItinerary([...otherDays, ...reordered]);
    },
    [itinerary, activeDay, persistItinerary]
  );

  const handleToggleVisited = useCallback(
    (locId: number) => {
      const next = itinerary.map((i) =>
        i.dayNumber === activeDay && i.locationId === locId
          ? { ...i, visited: !i.visited }
          : i
      );
      void persistItinerary(next);
    },
    [itinerary, activeDay, persistItinerary]
  );

  const handleUpdateStopTime = useCallback(
    (locId: number, time: string) => {
      const next = itinerary.map((i) =>
        i.dayNumber === activeDay && i.locationId === locId
          ? { ...i, plannedTime: time }
          : i
      );
      void persistItinerary(next);
    },
    [itinerary, activeDay, persistItinerary]
  );

  const handleToggleCategory = (cat: Category) => {
    setSelectedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-50">
      {/* Top Navigation Bar */}
      <header className="z-30 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 shadow-xs">
        {/* Left: Brand + Live status */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-xs font-black tracking-tight text-white">
              JP
            </span>
            <div className="leading-tight">
              <h1 className="text-sm font-extrabold tracking-tight text-slate-900">
                WAIGD Live Itinerary
              </h1>
              <div className="flex items-center gap-2 text-[10px] text-slate-500">
                <span>
                  JST {jstClock.timeText} ({jstClock.dayOfWeek})
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  <Radio
                    className={`h-2.5 w-2.5 ${
                      liveConnected ? "text-emerald-500" : "text-slate-400"
                    }`}
                  />
                  {liveConnected ? "Live Sync" : "Connecting"}
                </span>
                <span className="hidden md:inline">
                  · {initialStorageMode === "postgres" ? "PostgreSQL" : "Local Store"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Center: Multi-Scale 4-City + Overview Switcher */}
        <nav
          className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1"
          aria-label="Map zoom view switcher"
        >
          <button
            type="button"
            onClick={() => setActiveView("Overview")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
              activeView === "Overview"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-700 hover:bg-white"
            }`}
          >
            <Globe2 className="h-3.5 w-3.5" />
            Overview
            <span className="opacity-75">({locations.length})</span>
          </button>

          {CITIES.map((city) => {
            const cfg = CITY_CONFIGS[city];
            const count = locations.filter((l) => l.city === city).length;
            const w = weather?.[city];
            const active = activeView === city;
            return (
              <button
                key={city}
                type="button"
                onClick={() => setActiveView(city)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  active ? "text-white shadow-xs" : "text-slate-700 hover:bg-white"
                }`}
                style={active ? { backgroundColor: cfg.accentColor } : undefined}
                title={`${cfg.hanko} ${city} (${count} spots)`}
              >
                <span
                  className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border font-serif text-[9px] font-bold leading-none"
                  style={
                    active
                      ? {
                          borderColor: "rgba(255,255,255,0.8)",
                          color: "#ffffff",
                          backgroundColor: "rgba(255,255,255,0.16)",
                        }
                      : {
                          borderColor: cfg.accentColor,
                          color: cfg.accentColor,
                          backgroundColor: `${cfg.accentColor}12`,
                        }
                  }
                >
                  {cfg.hanko}
                </span>
                <span>{city}</span>
                {w && (
                  <span
                    className={`hidden xl:inline-flex items-center gap-0.5 text-[10px] ${
                      active ? "text-white/90" : "text-slate-500"
                    }`}
                  >
                    {w.isRainy ? (
                      <CloudRain className="h-3 w-3" />
                    ) : (
                      <Sun className="h-3 w-3" />
                    )}
                    {w.tempC}°
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Upload DOCX/CSV Button + Export */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 transition cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload DOCX / CSV
          </button>

          <a
            href="/api/locations/export?format=csv"
            className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            title="Export all locations as CSV backup"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </a>

          {/* Mobile pane toggle */}
          <button
            type="button"
            onClick={() => setMobilePane((p) => (p === "map" ? "panel" : "map"))}
            className="lg:hidden inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800"
          >
            {mobilePane === "map" ? (
              <>
                <List className="h-3.5 w-3.5" />
                Itinerary
              </>
            ) : (
              <>
                <MapIcon className="h-3.5 w-3.5" />
                Map
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="relative flex flex-1 overflow-hidden">
        {/* Map Column */}
        <div
          className={`relative flex-1 ${
            mobilePane === "panel" ? "hidden lg:block" : "block"
          }`}
        >
          <MapCanvas
            locations={filteredLocations}
            allLocations={locations}
            activeView={activeView}
            onSelectView={(v) => setActiveView(v)}
            selectedLocationId={selectedLocationId}
            onSelectLocation={(loc) => setSelectedLocationId(loc?.id ?? null)}
            activeDayItems={activeDayItems}
            activeDay={activeDay}
            weather={weather}
            recentlyAddedIds={recentlyAddedIds}
          />

          <LocationDetailCard
            location={selectedLocation}
            activeDay={activeDay}
            inActiveDay={
              selectedLocation
                ? activeDayItems.some((i) => i.locationId === selectedLocation.id)
                : false
            }
            onAddToDay={handleAddLocationToDay}
            onRemoveFromDay={handleRemoveLocationFromDay}
            onZoomCity={() => {
              if (selectedLocation) setActiveView(selectedLocation.city);
            }}
            onClose={() => setSelectedLocationId(null)}
          />
        </div>

        {/* Sidebar Column */}
        <div
          className={`w-full lg:w-[390px] xl:w-[420px] shrink-0 ${
            mobilePane === "map" ? "hidden lg:block" : "block"
          }`}
        >
          <ItineraryPanel
            allLocations={locations}
            filteredLocations={filteredLocations}
            selectedCategories={selectedCategories}
            onToggleCategory={handleToggleCategory}
            onClearCategories={() => setSelectedCategories(new Set())}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedLocationId={selectedLocationId}
            onSelectLocation={(loc) => {
              setSelectedLocationId(loc.id);
              setMobilePane("map");
            }}
            itineraryItems={itinerary}
            activeDay={activeDay}
            onChangeDay={(d) => setActiveDay(d)}
            totalDays={totalDays}
            onAddDay={() => {
              const next = totalDays + 1;
              setExtraDays(next);
              setActiveDay(next);
            }}
            onAddLocationToDay={handleAddLocationToDay}
            onRemoveLocationFromDay={handleRemoveLocationFromDay}
            onReorderActiveDay={handleReorderActiveDay}
            onToggleVisited={handleToggleVisited}
            onUpdateStopTime={handleUpdateStopTime}
          />
        </div>
      </main>

      {/* Toast notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* Client-side Upload DOCX/CSV Modal */}
      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onCommitted={(added) => {
          if (added.length > 0) {
            setLocations((prev) => {
              const existingIds = new Set(prev.map((l) => l.id));
              const fresh = added.filter((a) => !existingIds.has(a.id));
              return [...prev, ...fresh];
            });
            setRecentlyAddedIds(added.map((a) => a.id));
            setSelectedLocationId(added[0].id);
            showToast(`Added ${added.length} new marginal location(s) to the map!`);
          }
        }}
      />
    </div>
  );
}
