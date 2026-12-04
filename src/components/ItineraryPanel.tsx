"use client";

import React, { useMemo, useState } from "react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Calendar,
  Check,
  Clock,
  Compass,
  GripVertical,
  Plus,
  Search,
  Train,
  Trash2,
} from "lucide-react";
import {
  CATEGORIES,
  CATEGORY_STYLES,
  type Category,
} from "@/lib/constants";
import type { ItineraryItemRecord, LocationRecord } from "@/db/store";
import { estimateTransit } from "@/lib/transit";

interface SortableStopRowProps {
  item: ItineraryItemRecord;
  index: number;
  location: LocationRecord;
  isSelected: boolean;
  onSelect: () => void;
  onToggleVisited: () => void;
  onUpdateTime: (time: string) => void;
  onRemove: () => void;
}

function SortableStopRow({
  item,
  index,
  location,
  isSelected,
  onSelect,
  onToggleVisited,
  onUpdateTime,
  onRemove,
}: SortableStopRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.locationId,
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1,
  };

  const catStyle = CATEGORY_STYLES[location.category];

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group flex items-start gap-2 rounded-xl border p-2.5 transition ${
        isSelected
          ? "border-indigo-400 bg-indigo-50/60 shadow-sm"
          : "border-slate-200 bg-white hover:border-slate-300"
      }`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="mt-1 cursor-grab text-slate-300 hover:text-slate-600 active:cursor-grabbing"
        aria-label="Drag to reorder"
      >
        <GripVertical className="h-4 w-4" />
      </button>

      <div
        className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white shadow-sm"
        style={{ backgroundColor: catStyle.color }}
      >
        {index + 1}
      </div>

      <div className="min-w-0 flex-1 cursor-pointer" onClick={onSelect}>
        <div className="flex items-center gap-1.5">
          <span
            className={`truncate text-xs font-bold ${
              item.visited ? "line-through text-slate-400" : "text-slate-900"
            }`}
          >
            {location.name}
          </span>
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
          <span>{location.city}</span>
          <span>·</span>
          <span>{catStyle.shortLabel}</span>
          <label
            className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-slate-700"
            onClick={(e) => e.stopPropagation()}
          >
            <Clock className="h-2.5 w-2.5 text-slate-400" />
            <input
              type="time"
              value={item.plannedTime ?? "10:00"}
              onChange={(e) => onUpdateTime(e.target.value)}
              className="bg-transparent text-[10px] font-mono outline-none w-12"
            />
          </label>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleVisited}
          className={`rounded-lg p-1 transition ${
            item.visited
              ? "bg-emerald-100 text-emerald-700"
              : "text-slate-300 hover:bg-slate-100 hover:text-emerald-600"
          }`}
          title={item.visited ? "Mark unvisited" : "Mark visited"}
        >
          <Check className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="rounded-lg p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-600 transition"
          title="Remove from day"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

interface ItineraryPanelProps {
  allLocations: LocationRecord[];
  filteredLocations: LocationRecord[];
  selectedCategories: Set<Category>;
  onToggleCategory: (cat: Category) => void;
  onClearCategories: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedLocationId: number | null;
  onSelectLocation: (loc: LocationRecord) => void;
  itineraryItems: ItineraryItemRecord[];
  activeDay: number;
  onChangeDay: (day: number) => void;
  totalDays: number;
  onAddDay: () => void;
  onAddLocationToDay: (loc: LocationRecord) => void;
  onRemoveLocationFromDay: (locId: number) => void;
  onReorderActiveDay: (orderedLocationIds: number[]) => void;
  onToggleVisited: (locId: number) => void;
  onUpdateStopTime: (locId: number, time: string) => void;
}

export function ItineraryPanel({
  allLocations,
  filteredLocations,
  selectedCategories,
  onToggleCategory,
  onClearCategories,
  searchQuery,
  onSearchChange,
  selectedLocationId,
  onSelectLocation,
  itineraryItems,
  activeDay,
  onChangeDay,
  totalDays,
  onAddDay,
  onAddLocationToDay,
  onRemoveLocationFromDay,
  onReorderActiveDay,
  onToggleVisited,
  onUpdateStopTime,
}: ItineraryPanelProps) {
  const [tab, setTab] = useState<"itinerary" | "explore">("itinerary");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const locationById = useMemo(
    () => new Map(allLocations.map((l) => [l.id, l])),
    [allLocations]
  );

  const activeDayItems = useMemo(
    () =>
      itineraryItems
        .filter((i) => i.dayNumber === activeDay)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [itineraryItems, activeDay]
  );

  const activeDayLocIds = useMemo(
    () => new Set(activeDayItems.map((i) => i.locationId)),
    [activeDayItems]
  );

  const dayTotals = useMemo(() => {
    let mins = 0;
    let legs = 0;
    for (let i = 0; i < activeDayItems.length - 1; i++) {
      const a = locationById.get(activeDayItems[i].locationId);
      const b = locationById.get(activeDayItems[i + 1].locationId);
      if (a && b) {
        mins += estimateTransit(a, b).minutes;
        legs++;
      }
    }
    return { mins, legs };
  }, [activeDayItems, locationById]);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = activeDayItems.findIndex((i) => i.locationId === Number(active.id));
    const newIndex = activeDayItems.findIndex((i) => i.locationId === Number(over.id));
    if (oldIndex === -1 || newIndex === -1) return;
    const reordered = arrayMove(activeDayItems, oldIndex, newIndex);
    onReorderActiveDay(reordered.map((i) => i.locationId));
  };

  return (
    <aside className="flex h-full flex-col border-l border-slate-200 bg-slate-50/80">
      {/* Primary Mode Switcher */}
      <div className="grid grid-cols-2 border-b border-slate-200 bg-white p-1.5 gap-1">
        <button
          type="button"
          onClick={() => setTab("itinerary")}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
            tab === "itinerary"
              ? "bg-slate-900 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Calendar className="h-3.5 w-3.5" />
          Live Itinerary
        </button>
        <button
          type="button"
          onClick={() => setTab("explore")}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
            tab === "explore"
              ? "bg-slate-900 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Compass className="h-3.5 w-3.5" />
          Explore ({filteredLocations.length})
        </button>
      </div>

      {tab === "itinerary" ? (
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Day selector strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2.5">
            {Array.from({ length: totalDays }, (_, idx) => idx + 1).map((day) => {
              const count = itineraryItems.filter((i) => i.dayNumber === day).length;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => onChangeDay(day)}
                  className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    activeDay === day
                      ? "bg-red-600 text-white shadow-sm"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  Day {day}
                  <span className="ml-1 opacity-75">({count})</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={onAddDay}
              className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2 py-1.5 text-xs font-medium text-slate-600 hover:border-slate-500 hover:text-slate-900"
              title="Add another trip day"
            >
              <Plus className="h-3 w-3" />
              Day
            </button>
          </div>

          {/* Day summary bar */}
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100/70 px-3.5 py-2 text-[11px] text-slate-600">
            <span className="font-semibold">
              Day {activeDay} · {activeDayItems.length} stop{activeDayItems.length === 1 ? "" : "s"}
            </span>
            {dayTotals.legs > 0 && (
              <span className="inline-flex items-center gap-1 font-medium text-indigo-700">
                <Train className="h-3 w-3" />
                ~{dayTotals.mins} min transit total
              </span>
            )}
          </div>

          {/* Drag-and-drop stop list */}
          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {activeDayItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
                <p className="text-xs font-semibold text-slate-700">No stops on Day {activeDay}</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Switch to the <strong>Explore</strong> tab or click any map pin to add locations.
                </p>
                <button
                  type="button"
                  onClick={() => setTab("explore")}
                  className="mt-3 inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Browse Locations
                </button>
              </div>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={activeDayItems.map((i) => i.locationId)}
                  strategy={verticalListSortingStrategy}
                >
                  {activeDayItems.map((item, idx) => {
                    const loc = locationById.get(item.locationId);
                    if (!loc) return null;
                    const nextItem = activeDayItems[idx + 1];
                    const nextLoc = nextItem ? locationById.get(nextItem.locationId) : undefined;
                    const transit = nextLoc ? estimateTransit(loc, nextLoc) : null;

                    return (
                      <React.Fragment key={item.locationId}>
                        <SortableStopRow
                          item={item}
                          index={idx}
                          location={loc}
                          isSelected={loc.id === selectedLocationId}
                          onSelect={() => onSelectLocation(loc)}
                          onToggleVisited={() => onToggleVisited(loc.id)}
                          onUpdateTime={(t) => onUpdateStopTime(loc.id, t)}
                          onRemove={() => onRemoveLocationFromDay(loc.id)}
                        />
                        {transit && (
                          <div className="flex items-center gap-2 px-4 py-0.5 text-[10px] text-slate-500">
                            <span className="h-3.5 w-0.5 bg-slate-300 ml-2.5" />
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${
                                transit.isInterCity
                                  ? "bg-indigo-100 text-indigo-800 font-semibold"
                                  : "bg-slate-200/70 text-slate-600"
                              }`}
                            >
                              {transit.isInterCity && <Train className="h-2.5 w-2.5" />}
                              {transit.label}
                            </span>
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </SortableContext>
              </DndContext>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Search + Strict 9-Category Filters */}
          <div className="space-y-2.5 border-b border-slate-200 bg-white p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search shrines, castles, Harry Potter, parks…"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {selectedCategories.size > 0 && (
                <button
                  type="button"
                  onClick={onClearCategories}
                  className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white"
                >
                  All ({allLocations.length})
                </button>
              )}
              {CATEGORIES.map((cat) => {
                const style = CATEGORY_STYLES[cat];
                const active = selectedCategories.has(cat);
                const count = allLocations.filter((l) => l.category === cat).length;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => onToggleCategory(cat)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                      active
                        ? "border-transparent text-white shadow-sm"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                    style={active ? { backgroundColor: style.color } : undefined}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: active ? "#ffffff" : style.color }}
                    />
                    {style.shortLabel}
                    <span className="opacity-70">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filtered location list */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {filteredLocations.length === 0 ? (
              <div className="rounded-xl bg-white p-5 text-center text-xs text-slate-500 border border-slate-200">
                No locations match the current city / category filter.
              </div>
            ) : (
              filteredLocations.map((loc) => {
                const style = CATEGORY_STYLES[loc.category];
                const inDay = activeDayLocIds.has(loc.id);
                const isSelected = loc.id === selectedLocationId;
                return (
                  <div
                    key={loc.id}
                    onClick={() => onSelectLocation(loc)}
                    className={`cursor-pointer rounded-xl border p-3 transition ${
                      isSelected
                        ? "border-indigo-400 bg-indigo-50/50 shadow-sm"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: style.color }}
                          />
                          <h4 className="truncate text-xs font-bold text-slate-900">{loc.name}</h4>
                        </div>
                        <div className="mt-0.5 text-[10px] font-medium text-slate-500">
                          {loc.city} · {loc.category}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (inDay) onRemoveLocationFromDay(loc.id);
                          else onAddLocationToDay(loc);
                        }}
                        className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
                          inDay
                            ? "bg-emerald-100 text-emerald-800 hover:bg-rose-100 hover:text-rose-700"
                            : "bg-slate-900 text-white hover:bg-indigo-700"
                        }`}
                      >
                        {inDay ? `Day ${activeDay} ✓` : `+ Day ${activeDay}`}
                      </button>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-slate-600">
                      {loc.description}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
