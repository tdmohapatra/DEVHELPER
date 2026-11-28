/**
 * Map & Travel Studio pure helpers:
 * Haversine distance, offline ETA estimation, weather code decoding, and simulated traffic/weather fallback.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

export type TravelMode = "driving" | "walking" | "cycling";

export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sin1 = Math.sin(dLat / 2);
  const sin2 = Math.sin(dLng / 2);
  const h = sin1 * sin1 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sin2 * sin2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function totalPathKm(points: LatLng[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++) {
    sum += haversineKm(points[i - 1], points[i]);
  }
  return sum;
}

export function estimateMinutes(distanceKm: number, mode: TravelMode): number {
  const speedKmh = mode === "driving" ? 48 : mode === "cycling" ? 16 : 5;
  return Math.max(1, Math.round((distanceKm / speedKmh) * 60));
}

export function weatherLabel(code: number): string {
  if (code === 0) return "Clear sky";
  if (code <= 3) return "Partly cloudy";
  if (code <= 48) return "Fog / Mist";
  if (code <= 67) return "Rain";
  if (code <= 77) return "Snow";
  if (code <= 82) return "Rain showers";
  return "Thunderstorm";
}

export interface WeatherSnapshot {
  tempC: number;
  windKmh: number;
  condition: string;
  source: "live" | "simulated";
}

export function simulatedWeather(lat: number, lng: number): WeatherSnapshot {
  const seed = Math.abs(Math.sin(lat * 12.9898 + lng * 78.233));
  const tempC = Math.round(18 + seed * 18);
  const windKmh = Math.round(6 + (seed * 20));
  const conditions = ["Clear sky", "Partly cloudy", "Light breeze", "Scattered showers"];
  return {
    tempC,
    windKmh,
    condition: conditions[Math.floor(seed * conditions.length) % conditions.length],
    source: "simulated",
  };
}

export interface TrafficIncident {
  id: string;
  severity: "low" | "moderate" | "heavy";
  summary: string;
  delayMin: number;
  source: "simulated";
}

export function simulateTrafficIncidents(points: LatLng[]): TrafficIncident[] {
  if (points.length < 2) return [];
  const dist = totalPathKm(points);
  const incidents: TrafficIncident[] = [];
  if (dist > 5) {
    incidents.push({
      id: "sim-1",
      severity: dist > 40 ? "heavy" : "moderate",
      summary: `Simulated congestion near midpoint (${Math.round(dist * 0.45)} km ahead)`,
      delayMin: Math.max(4, Math.round(dist * 0.15)),
      source: "simulated",
    });
  } else {
    incidents.push({
      id: "sim-clear",
      severity: "low",
      summary: "Simulated traffic: flowing smoothly along urban corridor",
      delayMin: 0,
      source: "simulated",
    });
  }
  return incidents;
}
