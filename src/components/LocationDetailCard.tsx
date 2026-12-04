"use client";

import React from "react";
import {
  Check,
  ExternalLink,
  MapPin,
  Navigation,
  Plus,
  X,
} from "lucide-react";
import { CATEGORY_STYLES, CITY_CONFIGS } from "@/lib/constants";
import type { LocationRecord } from "@/db/store";
import { getGoogleMapsDirectionsUrl } from "@/lib/transit";

interface LocationDetailCardProps {
  location: LocationRecord | null;
  activeDay: number;
  inActiveDay: boolean;
  onAddToDay: (loc: LocationRecord) => void;
  onRemoveFromDay: (locId: number) => void;
  onZoomCity: () => void;
  onClose: () => void;
}

export function LocationDetailCard({
  location,
  activeDay,
  inActiveDay,
  onAddToDay,
  onRemoveFromDay,
  onZoomCity,
  onClose,
}: LocationDetailCardProps) {
  if (!location) return null;

  const catStyle = CATEGORY_STYLES[location.category];
  const cityCfg = CITY_CONFIGS[location.city];

  return (
    <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:w-96 z-20 rounded-2xl bg-white/97 p-4 shadow-2xl border border-slate-200 backdrop-blur">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
              style={{ backgroundColor: catStyle.color }}
            >
              {location.category}
            </span>
            <span
              className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-800 border border-slate-200"
              style={{ borderLeftWidth: "3px", borderLeftColor: cityCfg.accentColor }}
            >
              {cityCfg.label} {cityCfg.jpLabel}
            </span>
            {location.coordSource === "geocoded" && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                Geocoded
              </span>
            )}
          </div>
          <h3 className="text-base font-bold text-slate-900 leading-snug">{location.name}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Close location details"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <p className="mt-2 text-xs leading-relaxed text-slate-600">{location.description}</p>

      <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-400 font-mono">
        <span className="inline-flex items-center gap-1">
          <MapPin className="h-3 w-3" />
          {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}
        </span>
        <span className="truncate max-w-[140px]" title={location.sourceFilename}>
          src: {location.sourceFilename}
        </span>
      </div>

      {location.sameBuildingNotice && (
        <div className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 border border-amber-200">
          {location.sameBuildingNotice}
        </div>
      )}

      <div className="mt-3.5 flex items-center gap-2">
        {inActiveDay ? (
          <button
            type="button"
            onClick={() => onRemoveFromDay(location.id)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 border border-emerald-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition"
          >
            <Check className="h-3.5 w-3.5" />
            In Day {activeDay} (Remove)
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onAddToDay(location)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            Add to Day {activeDay}
          </button>
        )}

        <button
          type="button"
          onClick={onZoomCity}
          className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          title={`Zoom into ${location.city}`}
        >
          {location.city}
        </button>

        <a
          href={getGoogleMapsDirectionsUrl(location)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          title="Open live transit directions in Google Maps"
        >
          <Navigation className="h-3.5 w-3.5" />
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </div>
  );
}
