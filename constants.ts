export const CITIES = ["Kyoto", "Osaka", "Nagoya", "Nara"] as const;
export type City = (typeof CITIES)[number];

export const CATEGORIES = [
  "Natural Landscape",
  "Scenic Cityscape",
  "Harry Potter",
  "English Show",
  "Tabelog Restaurant",
  "Shinto Shrine",
  "Buddhist Temple",
  "Palace or Castle",
  "Park",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const EXPECTED_HEADERS = [
  "Name",
  "Category",
  "City",
  "Latitude",
  "Longitude",
  "Description",
] as const;

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_UPLOAD_ROWS = 200;
export const MAX_DESCRIPTION_CHARS = 300;
export const PROXIMITY_METERS = 50; // Matches WAIGD_LocationTemplate.docx rule
export const ALIAS_NAME_SIMILARITY_THRESHOLD = 0.6;

export interface CityConfig {
  id: City;
  hanko: "京" | "阪" | "名" | "奈";
  label: string;
  jpLabel: string;
  center: [number, number]; // [lng, lat] for MapLibre
  zoom: number;
  bbox: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
  accentColor: string;
}

export const CITY_CONFIGS: Record<City, CityConfig> = {
  Kyoto: {
    id: "Kyoto",
    hanko: "京",
    label: "Kyoto",
    jpLabel: "京都",
    center: [135.755, 35.0116],
    zoom: 12.1,
    bbox: [135.55, 34.88, 135.88, 35.2],
    accentColor: "#b91c1c",
  },
  Osaka: {
    id: "Osaka",
    hanko: "阪",
    label: "Osaka",
    jpLabel: "大阪",
    center: [135.495, 34.688],
    zoom: 11.8,
    bbox: [135.35, 34.57, 135.62, 34.87],
    accentColor: "#d97706",
  },
  Nagoya: {
    id: "Nagoya",
    hanko: "名",
    label: "Nagoya",
    jpLabel: "名古屋",
    center: [136.904, 35.158],
    zoom: 12.2,
    bbox: [136.78, 35.03, 137.06, 35.27],
    accentColor: "#1d4ed8",
  },
  Nara: {
    id: "Nara",
    hanko: "奈",
    label: "Nara",
    jpLabel: "奈良",
    center: [135.838, 34.6851],
    zoom: 13.4,
    bbox: [135.7, 34.6, 135.95, 34.76],
    accentColor: "#047857",
  },
};

export const OVERVIEW_VIEW = {
  center: [136.18, 34.89] as [number, number],
  zoom: 7.9,
};

export const CORRIDOR_BBOX: [number, number, number, number] = [
  135.3, 34.5, 137.15, 35.35,
];

export interface CategoryStyle {
  category: Category;
  color: string;
  bgClass: string;
  textClass: string;
  shortLabel: string;
  icon: string;
}

export const CATEGORY_STYLES: Record<Category, CategoryStyle> = {
  "Natural Landscape": {
    category: "Natural Landscape",
    color: "#15803d",
    bgClass: "bg-emerald-100 border-emerald-300",
    textClass: "text-emerald-900",
    shortLabel: "Nature",
    icon: "trees",
  },
  "Scenic Cityscape": {
    category: "Scenic Cityscape",
    color: "#0284c7",
    bgClass: "bg-sky-100 border-sky-300",
    textClass: "text-sky-900",
    shortLabel: "Cityscape",
    icon: "building",
  },
  "Harry Potter": {
    category: "Harry Potter",
    color: "#6d28d9",
    bgClass: "bg-violet-100 border-violet-300",
    textClass: "text-violet-900",
    shortLabel: "Harry Potter",
    icon: "sparkles",
  },
  "English Show": {
    category: "English Show",
    color: "#db2777",
    bgClass: "bg-pink-100 border-pink-300",
    textClass: "text-pink-900",
    shortLabel: "English Show",
    icon: "ticket",
  },
  "Tabelog Restaurant": {
    category: "Tabelog Restaurant",
    color: "#ea580c",
    bgClass: "bg-orange-100 border-orange-300",
    textClass: "text-orange-900",
    shortLabel: "Tabelog",
    icon: "utensils",
  },
  "Shinto Shrine": {
    category: "Shinto Shrine",
    color: "#dc2626",
    bgClass: "bg-red-100 border-red-300",
    textClass: "text-red-900",
    shortLabel: "Shrine",
    icon: "torii",
  },
  "Buddhist Temple": {
    category: "Buddhist Temple",
    color: "#b45309",
    bgClass: "bg-amber-100 border-amber-300",
    textClass: "text-amber-900",
    shortLabel: "Temple",
    icon: "landmark",
  },
  "Palace or Castle": {
    category: "Palace or Castle",
    color: "#4338ca",
    bgClass: "bg-indigo-100 border-indigo-300",
    textClass: "text-indigo-900",
    shortLabel: "Castle",
    icon: "castle",
  },
  Park: {
    category: "Park",
    color: "#0d9488",
    bgClass: "bg-teal-100 border-teal-300",
    textClass: "text-teal-900",
    shortLabel: "Park",
    icon: "flower",
  },
};

/** Stylized inter-city rail corridors shown at overview zoom */
export const RAIL_CORRIDORS_GEOJSON = {
  type: "FeatureCollection" as const,
  features: [
    {
      type: "Feature" as const,
      properties: { name: "Tokaido Shinkansen / JR Line (Osaka – Kyoto – Nagoya)", kind: "shinkansen" },
      geometry: {
        type: "LineString" as const,
        coordinates: [
          [135.495, 34.7025], // Osaka
          [135.7588, 34.9858], // Kyoto
          [136.13, 35.17], // Maibara curve
          [136.8815, 35.1709], // Nagoya
        ],
      },
    },
    {
      type: "Feature" as const,
      properties: { name: "Kintetsu / JR Nara Line (Kyoto – Nara)", kind: "regional" },
      geometry: {
        type: "LineString" as const,
        coordinates: [
          [135.7588, 34.9858], // Kyoto
          [135.8275, 34.684], // Nara
        ],
      },
    },
    {
      type: "Feature" as const,
      properties: { name: "Kintetsu Nara Line (Osaka – Nara)", kind: "regional" },
      geometry: {
        type: "LineString" as const,
        coordinates: [
          [135.5003, 34.6669], // Osaka Namba
          [135.8275, 34.684], // Nara
        ],
      },
    },
  ],
};

/** Approximate inter-city rail minutes for itinerary travel estimates */
export const INTERCITY_TRANSIT_MINUTES: Record<string, { minutes: number; mode: string }> = {
  "Kyoto->Osaka": { minutes: 29, mode: "JR Special Rapid (29 min)" },
  "Osaka->Kyoto": { minutes: 29, mode: "JR Special Rapid (29 min)" },
  "Kyoto->Nagoya": { minutes: 34, mode: "Tokaido Shinkansen (34 min)" },
  "Nagoya->Kyoto": { minutes: 34, mode: "Tokaido Shinkansen (34 min)" },
  "Osaka->Nagoya": { minutes: 49, mode: "Tokaido Shinkansen (49 min)" },
  "Nagoya->Osaka": { minutes: 49, mode: "Tokaido Shinkansen (49 min)" },
  "Kyoto->Nara": { minutes: 35, mode: "Kintetsu Express (35 min)" },
  "Nara->Kyoto": { minutes: 35, mode: "Kintetsu Express (35 min)" },
  "Osaka->Nara": { minutes: 38, mode: "Kintetsu Rapid Express (38 min)" },
  "Nara->Osaka": { minutes: 38, mode: "Kintetsu Rapid Express (38 min)" },
  "Nara->Nagoya": { minutes: 85, mode: "Kintetsu + Shinkansen via Kyoto (~85 min)" },
  "Nagoya->Nara": { minutes: 85, mode: "Shinkansen + Kintetsu via Kyoto (~85 min)" },
};
