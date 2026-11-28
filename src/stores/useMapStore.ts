import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { TravelMode } from "@/tools/lib/mapStudio";

export interface SavedPlace {
  id: string;
  name: string;
  lat: number;
  lng: number;
  note?: string;
}

export interface TrackedMarker {
  id: string;
  label: string;
  lat: number;
  lng: number;
  status: string;
  updatedAt: number;
}

export interface RouteHistoryItem {
  id: string;
  at: number;
  mode: TravelMode;
  distanceKm: number;
  durationMin: number;
  waypoints: { name: string; lat: number; lng: number }[];
  note?: string;
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

function loadLegacyStarMapPlaces(): SavedPlace[] {
  try {
    const raw = localStorage.getItem("indiaMap_savedPlaces_v2");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.lat === "number" && typeof p.lng === "number")
      .map((p) => ({ id: String(p.id ?? uid()), name: String(p.name ?? "Saved Place"), lat: p.lat, lng: p.lng }));
  } catch {
    return [];
  }
}

interface MapState {
  savedPlaces: SavedPlace[];
  trackedMarkers: TrackedMarker[];
  routeHistory: RouteHistoryItem[];
  travelNotes: string;

  addPlace: (p: Omit<SavedPlace, "id">) => void;
  updatePlaceNote: (id: string, note: string) => void;
  removePlace: (id: string) => void;
  clearPlaces: () => void;

  addTrackedMarker: (m: Omit<TrackedMarker, "id" | "updatedAt">) => void;
  moveTrackedMarkersRandomly: () => void;
  removeTrackedMarker: (id: string) => void;

  pushRouteHistory: (item: Omit<RouteHistoryItem, "id" | "at">) => void;
  clearRouteHistory: () => void;
  setTravelNotes: (notes: string) => void;
}

export const useMapStore = create<MapState>()(
  persist(
    (set) => ({
      savedPlaces: loadLegacyStarMapPlaces(),
      trackedMarkers: [
        { id: "unit-1", label: "Courier Unit #1 (Delhi)", lat: 28.6139, lng: 77.209, status: "En route", updatedAt: Date.now() },
        { id: "unit-2", label: "Field Node #2 (Bengaluru)", lat: 12.9716, lng: 77.5946, status: "Monitoring", updatedAt: Date.now() },
      ],
      routeHistory: [],
      travelNotes: "",

      addPlace: (p) =>
        set((s) => ({ savedPlaces: [...s.savedPlaces, { ...p, id: uid() }] })),
      updatePlaceNote: (id, note) =>
        set((s) => ({ savedPlaces: s.savedPlaces.map((p) => (p.id === id ? { ...p, note } : p)) })),
      removePlace: (id) =>
        set((s) => ({ savedPlaces: s.savedPlaces.filter((p) => p.id !== id) })),
      clearPlaces: () => set({ savedPlaces: [] }),

      addTrackedMarker: (m) =>
        set((s) => ({ trackedMarkers: [...s.trackedMarkers, { ...m, id: uid(), updatedAt: Date.now() }] })),
      moveTrackedMarkersRandomly: () =>
        set((s) => ({
          trackedMarkers: s.trackedMarkers.map((m) => ({
            ...m,
            lat: m.lat + (Math.random() - 0.5) * 0.012,
            lng: m.lng + (Math.random() - 0.5) * 0.012,
            updatedAt: Date.now(),
          })),
        })),
      removeTrackedMarker: (id) =>
        set((s) => ({ trackedMarkers: s.trackedMarkers.filter((m) => m.id !== id) })),

      pushRouteHistory: (item) =>
        set((s) => ({
          routeHistory: [{ ...item, id: uid(), at: Date.now() }, ...s.routeHistory].slice(0, 25),
        })),
      clearRouteHistory: () => set({ routeHistory: [] }),
      setTravelNotes: (travelNotes) => set({ travelNotes }),
    }),
    { name: "devhelper-map" },
  ),
);
