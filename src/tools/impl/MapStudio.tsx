import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Map as MapIcon,
  Search,
  Navigation,
  Layers,
  Car,
  PersonStanding,
  Bike,
  Play,
  Pause,
  RotateCcw,
  Trash2,
  Bookmark,
  Plus,
  CloudSun,
  AlertTriangle,
  History,
  Radio,
  ArrowUp,
  ArrowDown,
  PanelLeftClose,
  PanelLeftOpen,
  ExternalLink,
} from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { executeRequest } from "@/lib/http";
import { cn } from "@/lib/utils";
import { useMapStore } from "@/stores/useMapStore";
import {
  estimateMinutes,
  simulateTrafficIncidents,
  simulatedWeather,
  totalPathKm,
  weatherLabel,
  type LatLng,
  type TrafficIncident,
  type TravelMode,
  type WeatherSnapshot,
} from "@/tools/lib/mapStudio";

interface Waypoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

type BaseLayerId = "street" | "dark" | "satellite" | "osm";
type PanelTab = "route" | "places" | "tracking" | "weather" | "history";

export function MapStudio() {
  const store = useMapStore();

  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<PanelTab>("route");
  const [classicMode, setClassicMode] = useState(false);

  const [baseLayer, setBaseLayer] = useState<BaseLayerId>("street");
  const [trafficOverlay, setTrafficOverlay] = useState(false);
  const [liveGps, setLiveGps] = useState(false);
  const [recordTrail, setRecordTrail] = useState(true);
  const [userPos, setUserPos] = useState<LatLng | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [waypoints, setWaypoints] = useState<Waypoint[]>([]);
  const [mode, setMode] = useState<TravelMode>("driving");

  const [routeCoords, setRouteCoords] = useState<[number, number][]>([]);
  const [altCoords, setAltCoords] = useState<[number, number][]>([]);
  const [routeMeta, setRouteMeta] = useState<{
    distanceKm: number;
    durationMin: number;
    altDistanceKm?: number;
    altDurationMin?: number;
    source: "live" | "simulated";
  } | null>(null);
  const [focusRoute, setFocusRoute] = useState<"main" | "alt">("main");

  // Route simulation
  const [simPlaying, setSimPlaying] = useState(false);
  const [simSpeed, setSimSpeed] = useState(2);
  const [simIndex, setSimIndex] = useState(0);

  // Weather & Traffic & Alerts
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [trafficIncidents, setTrafficIncidents] = useState<TrafficIncident[]>([]);
  const [alerts, setAlerts] = useState<string[]>([]);

  // Multi-location tracking form
  const [newTrackLabel, setNewTrackLabel] = useState("");
  const [newTrackLat, setNewTrackLat] = useState("19.0760");
  const [newTrackLng, setNewTrackLng] = useState("72.8777");
  const [simFleet, setSimFleet] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const trafficLayerRef = useRef<L.TileLayer | null>(null);
  const waypointLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const trackedLayerRef = useRef<L.LayerGroup | null>(null);
  const simMarkerRef = useRef<L.Marker | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const trailLineRef = useRef<L.Polyline | null>(null);
  const trailPointsRef = useRef<[number, number][]>([]);
  const watchIdRef = useRef<number | null>(null);

  const addAlert = useCallback((msg: string) => {
    setAlerts((prev) => [`${new Date().toLocaleTimeString()} · ${msg}`, ...prev].slice(0, 12));
  }, []);

  const addWaypoint = useCallback((lat: number, lng: number, name?: string) => {
    setWaypoints((prev) => {
      if (prev.some((w) => Math.abs(w.lat - lat) < 0.0001 && Math.abs(w.lng - lng) < 0.0001)) return prev;
      return [...prev, { id: String(Date.now() + Math.random()), name: name || `Stop ${prev.length + 1}`, lat, lng }];
    });
  }, []);

  // Initialize Leaflet map (preserved from star_map.html defaults: India center [22.5726, 78.9629])
  useEffect(() => {
    if (classicMode || !mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
      maxZoom: 19,
      preferCanvas: true,
    }).setView([22.5726, 78.9629], 5);

    waypointLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    trackedLayerRef.current = L.layerGroup().addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      addWaypoint(e.latlng.lat, e.latlng.lng);
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      trafficLayerRef.current = null;
      simMarkerRef.current = null;
      userMarkerRef.current = null;
      trailLineRef.current = null;
    };
  }, [classicMode, addWaypoint]);

  // Swap base tile layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseLayerRef.current) map.removeLayer(baseLayerRef.current);

    const urls: Record<BaseLayerId, { url: string; attr: string }> = {
      street: { url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", attr: "© OpenStreetMap, © CartoDB" },
      dark: { url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", attr: "© OpenStreetMap, © CartoDB" },
      satellite: { url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", attr: "© Esri" },
      osm: { url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attr: "© OpenStreetMap" },
    };
    const spec = urls[baseLayer];
    baseLayerRef.current = L.tileLayer(spec.url, { maxZoom: 19, attribution: spec.attr }).addTo(map);
  }, [baseLayer, classicMode]);

  // Traffic / Transport tile overlay (from star_map.html)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (trafficOverlay) {
      if (!trafficLayerRef.current) {
        trafficLayerRef.current = L.tileLayer(
          "https://{s}.tile.thunderforest.com/transport/{z}/{x}/{y}.png?apikey=6170aad10dfd42a38d4d8c709a536f38",
          { maxZoom: 19, opacity: 0.7, attribution: "© Thunderforest" },
        );
      }
      trafficLayerRef.current.addTo(map);
    } else if (trafficLayerRef.current) {
      map.removeLayer(trafficLayerRef.current);
    }
  }, [trafficOverlay]);

  // Render Waypoints
  useEffect(() => {
    const group = waypointLayerRef.current;
    if (!group) return;
    group.clearLayers();
    waypoints.forEach((w, idx) => {
      const marker = L.marker([w.lat, w.lng], {
        draggable: true,
        icon: L.divIcon({
          className: "",
          html: `<div style="background:#4f46e5;color:#fff;width:24px;height:24px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.4)">${idx + 1}</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
      });
      marker.bindPopup(`<b>${w.name}</b><br/>${w.lat.toFixed(5)}, ${w.lng.toFixed(5)}`);
      marker.on("dragend", () => {
        const p = marker.getLatLng();
        setWaypoints((cur) => cur.map((item) => (item.id === w.id ? { ...item, lat: p.lat, lng: p.lng } : item)));
      });
      marker.addTo(group);
    });
  }, [waypoints]);

  // Render Tracked Markers
  useEffect(() => {
    const group = trackedLayerRef.current;
    if (!group) return;
    group.clearLayers();
    store.trackedMarkers.forEach((m) => {
      const mk = L.marker([m.lat, m.lng], {
        icon: L.divIcon({
          className: "",
          html: `<div style="background:#10b981;color:#fff;padding:2px 6px;border-radius:9999px;font-size:10px;font-weight:600;border:1.5px solid #fff;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.4)">${m.label}</div>`,
          iconSize: [90, 20],
          iconAnchor: [45, 10],
        }),
      });
      mk.bindPopup(`<b>${m.label}</b><br/>Status: ${m.status}<br/>${m.lat.toFixed(4)}, ${m.lng.toFixed(4)}`);
      mk.addTo(group);
    });
  }, [store.trackedMarkers]);

  // Render Route Polylines
  useEffect(() => {
    const group = routeLayerRef.current;
    if (!group) return;
    group.clearLayers();
    const color = mode === "driving" ? "#22c55e" : mode === "walking" ? "#f59e0b" : "#3b82f6";
    if (altCoords.length > 1) {
      L.polyline(altCoords, {
        color: "#ef4444",
        weight: focusRoute === "alt" ? 6 : 4,
        opacity: focusRoute === "alt" ? 0.95 : 0.6,
        dashArray: "8, 8",
      }).addTo(group);
    }
    if (routeCoords.length > 1) {
      L.polyline(routeCoords, {
        color,
        weight: focusRoute === "main" ? 6 : 4,
        opacity: focusRoute === "main" ? 0.95 : 0.65,
      }).addTo(group);
    }
  }, [routeCoords, altCoords, mode, focusRoute]);

  // Live GPS Tracking
  useEffect(() => {
    const map = mapRef.current;
    if (!liveGps || !navigator.geolocation) {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setUserPos({ lat, lng });
        if (map) {
          if (!userMarkerRef.current) {
            userMarkerRef.current = L.marker([lat, lng], {
              icon: L.divIcon({
                className: "",
                html: '<div style="background:#0ea5e9;width:14px;height:14px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 10px rgba(14,165,233,.7)"></div>',
                iconSize: [14, 14],
                iconAnchor: [7, 7],
              }),
            }).addTo(map);
          } else {
            userMarkerRef.current.setLatLng([lat, lng]);
          }
          if (recordTrail) {
            trailPointsRef.current.push([lat, lng]);
            if (trailLineRef.current) map.removeLayer(trailLineRef.current);
            if (trailPointsRef.current.length > 1) {
              trailLineRef.current = L.polyline(trailPointsRef.current, { color: "#f43f5e", weight: 3, opacity: 0.6 }).addTo(map);
            }
          }
        }
      },
      (err) => {
        toast.error(`Geolocation error: ${err.message}`);
        setLiveGps(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
    );
    return () => {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
    };
  }, [liveGps, recordTrail]);

  // Simulated Fleet Movement
  useEffect(() => {
    if (!simFleet) return;
    const id = setInterval(() => store.moveTrackedMarkersRandomly(), 2500);
    return () => clearInterval(id);
  }, [simFleet, store]);

  // Route Simulation Playback
  useEffect(() => {
    if (!simPlaying || routeCoords.length < 2) return;
    const id = setInterval(() => {
      setSimIndex((cur) => {
        const next = cur + simSpeed;
        if (next >= routeCoords.length - 1) {
          setSimPlaying(false);
          addAlert("Simulated journey arrived at destination!");
          toast.success("Route simulation reached destination");
          return routeCoords.length - 1;
        }
        return next;
      });
    }, 120);
    return () => clearInterval(id);
  }, [simPlaying, simSpeed, routeCoords.length, addAlert]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || routeCoords.length === 0) {
      if (simMarkerRef.current && map) {
        map.removeLayer(simMarkerRef.current);
        simMarkerRef.current = null;
      }
      return;
    }
    const pos = routeCoords[Math.min(simIndex, routeCoords.length - 1)];
    if (!simMarkerRef.current) {
      simMarkerRef.current = L.marker(pos, {
        icon: L.divIcon({
          className: "",
          html: '<div style="background:#f59e0b;color:#000;width:22px;height:22px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.5)">▶</div>',
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        }),
      }).addTo(map);
    } else {
      simMarkerRef.current.setLatLng(pos);
    }
  }, [simIndex, routeCoords]);

  const fetchWeatherFor = async (lat: number, lng: number) => {
    try {
      const res = await executeRequest({
        method: "GET",
        url: `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}&current=temperature_2m,wind_speed_10m,weather_code`,
        headers: {},
      });
      if (!res.ok) throw new Error("Weather API error");
      const json = JSON.parse(res.body);
      const cur = json.current;
      const snap: WeatherSnapshot = {
        tempC: Math.round(cur.temperature_2m),
        windKmh: Math.round(cur.wind_speed_10m),
        condition: weatherLabel(Number(cur.weather_code ?? 0)),
        source: "live",
      };
      setWeather(snap);
      if (snap.condition.includes("Thunderstorm") || snap.windKmh > 35) {
        addAlert(`Weather advisory: ${snap.condition}, wind ${snap.windKmh} km/h`);
      }
    } catch {
      setWeather(simulatedWeather(lat, lng));
    }
  };

  const calculateRoute = async (pts: Waypoint[] = waypoints, travelMode: TravelMode = mode) => {
    if (pts.length < 2) return toast.error("Add at least 2 waypoints on the map or from search");
    setSimPlaying(false);
    setSimIndex(0);

    const coordsStr = pts.map((w) => `${w.lng},${w.lat}`).join(";");
    try {
      const res = await executeRequest({
        method: "GET",
        url: `https://router.project-osrm.org/route/v1/${travelMode}/${coordsStr}?overview=full&geometries=geojson&alternatives=true`,
        headers: {},
      });
      const data = JSON.parse(res.body);
      if (data.code !== "Ok" || !data.routes?.length) throw new Error("OSRM returned no route");
      const main = data.routes[0];
      const mainLine = (main.geometry.coordinates as [number, number][]).map((c) => [c[1], c[0]] as [number, number]);
      const alt = data.routes[1];
      const altLine = alt ? (alt.geometry.coordinates as [number, number][]).map((c) => [c[1], c[0]] as [number, number]) : [];
      const distKm = Number((main.distance / 1000).toFixed(2));
      const durMin = Math.max(1, Math.round(main.duration / 60));

      setRouteCoords(mainLine);
      setAltCoords(altLine);
      setRouteMeta({
        distanceKm: distKm,
        durationMin: durMin,
        altDistanceKm: alt ? Number((alt.distance / 1000).toFixed(2)) : undefined,
        altDurationMin: alt ? Math.max(1, Math.round(alt.duration / 60)) : undefined,
        source: "live",
      });
      if (mapRef.current && mainLine.length > 0) {
        mapRef.current.fitBounds(L.latLngBounds(mainLine), { padding: [40, 40] });
      }
      store.pushRouteHistory({
        mode: travelMode,
        distanceKm: distKm,
        durationMin: durMin,
        waypoints: pts.map((p) => ({ name: p.name, lat: p.lat, lng: p.lng })),
      });
      setTrafficIncidents(simulateTrafficIncidents(pts));
      void fetchWeatherFor(pts[pts.length - 1].lat, pts[pts.length - 1].lng);
      toast.success(`Route calculated: ${distKm} km · ${durMin} min`);
    } catch {
      // Offline / rate-limited fallback using Haversine straight-line segments
      const distKm = Number(totalPathKm(pts).toFixed(2));
      const durMin = estimateMinutes(distKm, travelMode);
      const line = pts.map((p) => [p.lat, p.lng] as [number, number]);
      setRouteCoords(line);
      setAltCoords([]);
      setRouteMeta({ distanceKm: distKm, durationMin: durMin, source: "simulated" });
      setTrafficIncidents(simulateTrafficIncidents(pts));
      setWeather(simulatedWeather(pts[pts.length - 1].lat, pts[pts.length - 1].lng));
      addAlert("OSRM unreachable — using simulated straight-line distance & ETA");
      toast.success(`Estimated route: ${distKm} km · ${durMin} min (offline estimate)`);
    }
  };

  const searchPlace = async () => {
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    try {
      const res = await executeRequest({
        method: "GET",
        url: `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=5`,
        headers: { "User-Agent": "DevHelper/0.1" },
      });
      const data = JSON.parse(res.body);
      if (!Array.isArray(data) || data.length === 0) {
        toast.error("Location not found");
        return;
      }
      const first = data[0];
      const lat = parseFloat(first.lat);
      const lng = parseFloat(first.lon);
      const label = String(first.display_name).split(",")[0];
      addWaypoint(lat, lng, label);
      mapRef.current?.flyTo([lat, lng], 13, { duration: 1.2 });
      void fetchWeatherFor(lat, lng);
    } catch (e) {
      toast.error(`Search failed: ${(e as Error).message}`);
    } finally {
      setSearching(false);
    }
  };

  const moveWaypoint = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= waypoints.length) return;
    const copy = [...waypoints];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setWaypoints(copy);
  };

  const simPct = routeCoords.length > 1 ? Math.round((simIndex / (routeCoords.length - 1)) * 100) : 0;

  return (
    <ToolShell
      toolId="map-studio"
      title="Map & Travel Studio"
      description="Interactive multi-stop routing, location tracking, route simulation, weather, traffic & saved star_map.html integration."
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant={classicMode ? "default" : "outline"} onClick={() => setClassicMode((v) => !v)}>
            <ExternalLink className="size-3.5" /> {classicMode ? "Studio Mode" : "Classic star_map.html"}
          </Button>
          {!classicMode && (
            <Button size="sm" variant="ghost" onClick={() => setPanelOpen((v) => !v)}>
              {panelOpen ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
            </Button>
          )}
        </div>
      }
    >
      {classicMode ? (
        <iframe
          src="/star_map.html"
          title="Classic Star Map"
          className="h-full w-full border-0"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
        />
      ) : (
        <div className="flex h-full min-h-0 overflow-hidden">
          {panelOpen && (
            <aside className="flex w-80 shrink-0 flex-col border-r border-border bg-card/40 overflow-hidden">
              <div className="flex gap-0.5 border-b border-border p-1.5 text-[11px]">
                {(
                  [
                    ["route", "Route"],
                    ["places", "Places"],
                    ["tracking", "Track"],
                    ["weather", "Traffic/Wx"],
                    ["history", "History"],
                  ] as [PanelTab, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setPanelTab(id)}
                    className={cn(
                      "flex-1 rounded px-1.5 py-1 font-medium",
                      panelTab === id ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
                {/* Search */}
                <div className="flex gap-1.5">
                  <Input
                    className="h-8 text-xs"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && searchPlace()}
                    placeholder="Search city or landmark…"
                  />
                  <Button size="sm" onClick={searchPlace} disabled={searching}><Search className="size-3.5" /></Button>
                </div>

                {panelTab === "route" && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">Stops ({waypoints.length})</span>
                      <div className="flex gap-1">
                        {userPos && (
                          <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => addWaypoint(userPos.lat, userPos.lng, "My Location")}>
                            + My Loc
                          </Button>
                        )}
                        {waypoints.length > 0 && (
                          <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px] text-destructive" onClick={() => { setWaypoints([]); setRouteCoords([]); setAltCoords([]); setRouteMeta(null); }}>
                            Clear
                          </Button>
                        )}
                      </div>
                    </div>

                    {waypoints.length === 0 ? (
                      <p className="rounded border border-dashed border-border p-3 text-center text-muted-foreground">
                        Click anywhere on the map or search above to add stops.
                      </p>
                    ) : (
                      <div className="space-y-1 max-h-44 overflow-y-auto">
                        {waypoints.map((w, i) => (
                          <div key={w.id} className="flex items-center gap-1 rounded border border-border px-2 py-1">
                            <span className="font-bold text-primary">{i + 1}.</span>
                            <span className="min-w-0 flex-1 truncate">{w.name}</span>
                            <button onClick={() => moveWaypoint(i, -1)} title="Move up" className="p-0.5 text-muted-foreground hover:text-foreground"><ArrowUp className="size-3" /></button>
                            <button onClick={() => moveWaypoint(i, 1)} title="Move down" className="p-0.5 text-muted-foreground hover:text-foreground"><ArrowDown className="size-3" /></button>
                            <button onClick={() => store.addPlace({ name: w.name, lat: w.lat, lng: w.lng })} title="Save place" className="p-0.5 text-amber-500"><Bookmark className="size-3" /></button>
                            <button onClick={() => setWaypoints((cur) => cur.filter((x) => x.id !== w.id))} title="Remove" className="p-0.5 text-destructive"><Trash2 className="size-3" /></button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          ["driving", Car, "Drive"],
                          ["walking", PersonStanding, "Walk"],
                          ["cycling", Bike, "Bike"],
                        ] as [TravelMode, typeof Car, string][]
                      ).map(([m, Icon, label]) => (
                        <Button key={m} size="sm" variant={mode === m ? "default" : "outline"} className="flex-1 h-8" onClick={() => setMode(m)}>
                          <Icon className="size-3.5" /> {label}
                        </Button>
                      ))}
                    </div>

                    <Button className="w-full" size="sm" onClick={() => calculateRoute()} disabled={waypoints.length < 2}>
                      <Navigation className="size-3.5" /> Plan Route
                    </Button>

                    {routeMeta && (
                      <div className="rounded-md border border-border bg-secondary/30 p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">Route Summary</span>
                          <Badge variant={routeMeta.source === "live" ? "success" : "warning"} className="text-[10px]">
                            {routeMeta.source === "live" ? "LIVE OSRM" : "SIMULATED ESTIMATE"}
                          </Badge>
                        </div>
                        <div>Main: <strong>{routeMeta.distanceKm} km</strong> · <strong>{routeMeta.durationMin} min</strong></div>
                        {routeMeta.altDistanceKm !== undefined && (
                          <div className="text-muted-foreground">Alt: {routeMeta.altDistanceKm} km · {routeMeta.altDurationMin} min</div>
                        )}
                        {altCoords.length > 0 && (
                          <div className="flex gap-1 pt-1">
                            <Button size="sm" variant={focusRoute === "main" ? "default" : "outline"} className="h-6 flex-1 text-[11px]" onClick={() => setFocusRoute("main")}>Main</Button>
                            <Button size="sm" variant={focusRoute === "alt" ? "default" : "outline"} className="h-6 flex-1 text-[11px]" onClick={() => setFocusRoute("alt")}>Alternate</Button>
                          </div>
                        )}
                      </div>
                    )}

                    {routeCoords.length > 1 && (
                      <div className="rounded-md border border-border p-2.5 space-y-2">
                        <div className="flex items-center justify-between font-semibold">
                          <span>Route Simulation</span>
                          <span>{simPct}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                          <div className="h-full bg-amber-500 transition-all" style={{ width: `${simPct}%` }} />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button size="sm" variant="outline" className="h-7" onClick={() => setSimPlaying((p) => !p)}>
                            {simPlaying ? <><Pause className="size-3" /> Pause</> : <><Play className="size-3" /> Play</>}
                          </Button>
                          <Button size="sm" variant="ghost" className="h-7" onClick={() => { setSimPlaying(false); setSimIndex(0); }}>
                            <RotateCcw className="size-3" />
                          </Button>
                          <select className="ml-auto h-7 rounded border border-input bg-transparent px-1.5 text-[11px]" value={simSpeed} onChange={(e) => setSimSpeed(Number(e.target.value))}>
                            <option value={1}>1x</option>
                            <option value={2}>2x</option>
                            <option value={5}>5x</option>
                            <option value={10}>10x</option>
                          </select>
                        </div>
                      </div>
                    )}

                    <div className="space-y-1">
                      <span className="font-semibold">Travel Notes</span>
                      <Textarea className="h-20 text-xs" value={store.travelNotes} onChange={(e) => store.setTravelNotes(e.target.value)} placeholder="Trip notes, fuel stops, hotel details…" />
                    </div>
                  </>
                )}

                {panelTab === "places" && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">Saved Locations ({store.savedPlaces.length})</span>
                      {store.savedPlaces.length > 0 && (
                        <Button size="sm" variant="ghost" className="h-6 px-2 text-destructive" onClick={store.clearPlaces}>Clear all</Button>
                      )}
                    </div>
                    {store.savedPlaces.map((p) => (
                      <div key={p.id} className="rounded border border-border p-2 space-y-1">
                        <div className="flex items-center gap-1.5">
                          <Bookmark className="size-3.5 text-amber-500 shrink-0" />
                          <span className="font-medium truncate flex-1">{p.name}</span>
                          <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" onClick={() => { addWaypoint(p.lat, p.lng, p.name); mapRef.current?.flyTo([p.lat, p.lng], 13); }}>+ Stop</Button>
                          <button onClick={() => store.removePlace(p.id)} className="text-destructive"><Trash2 className="size-3" /></button>
                        </div>
                        <Input className="h-7 text-[11px]" value={p.note ?? ""} onChange={(e) => store.updatePlaceNote(p.id, e.target.value)} placeholder="Location note…" />
                      </div>
                    ))}
                    {store.savedPlaces.length === 0 && <p className="text-muted-foreground">Bookmark any stop in the Route tab to save it here.</p>}
                  </div>
                )}

                {panelTab === "tracking" && (
                  <div className="space-y-3">
                    <div className="rounded border border-border p-2.5 space-y-2">
                      <div className="font-semibold">Device GPS</div>
                      <label className="flex items-center gap-2"><input type="checkbox" checked={liveGps} onChange={(e) => setLiveGps(e.target.checked)} /> Enable live browser geolocation</label>
                      <label className="flex items-center gap-2"><input type="checkbox" checked={recordTrail} onChange={(e) => setRecordTrail(e.target.checked)} /> Record position trail</label>
                    </div>

                    <div className="rounded border border-border p-2.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">Multi-Location Monitor</span>
                        <Badge variant="warning" className="text-[10px]">{simFleet ? "SIMULATING" : "MANUAL"}</Badge>
                      </div>
                      <label className="flex items-center gap-2"><input type="checkbox" checked={simFleet} onChange={(e) => setSimFleet(e.target.checked)} /> Simulate live asset movement</label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <Input className="h-7 text-xs col-span-2" value={newTrackLabel} onChange={(e) => setNewTrackLabel(e.target.value)} placeholder="Label (e.g. Van #4)" />
                        <Input className="h-7 text-xs" value={newTrackLat} onChange={(e) => setNewTrackLat(e.target.value)} placeholder="Lat" />
                        <Input className="h-7 text-xs" value={newTrackLng} onChange={(e) => setNewTrackLng(e.target.value)} placeholder="Lng" />
                      </div>
                      <Button size="sm" className="w-full" onClick={() => {
                        const lat = parseFloat(newTrackLat);
                        const lng = parseFloat(newTrackLng);
                        if (!newTrackLabel.trim() || Number.isNaN(lat) || Number.isNaN(lng)) return toast.error("Valid label and coordinates required");
                        store.addTrackedMarker({ label: newTrackLabel.trim(), lat, lng, status: "Active" });
                        setNewTrackLabel("");
                      }}>
                        <Plus className="size-3.5" /> Add Tracked Location
                      </Button>
                      <div className="space-y-1 pt-1">
                        {store.trackedMarkers.map((m) => (
                          <div key={m.id} className="flex items-center gap-1.5 rounded border border-border/60 px-2 py-1">
                            <Radio className="size-3 text-success shrink-0" />
                            <button className="flex-1 truncate text-left" onClick={() => mapRef.current?.flyTo([m.lat, m.lng], 12)}>{m.label}</button>
                            <button onClick={() => store.removeTrackedMarker(m.id)} className="text-destructive"><Trash2 className="size-3" /></button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {panelTab === "weather" && (
                  <div className="space-y-3">
                    <div className="rounded border border-border p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1 font-semibold"><CloudSun className="size-4 text-sky-400" /> Weather</span>
                        {weather && <Badge variant={weather.source === "live" ? "success" : "warning"} className="text-[10px]">{weather.source.toUpperCase()}</Badge>}
                      </div>
                      {weather ? (
                        <div className="space-y-0.5">
                          <div>Condition: <strong>{weather.condition}</strong></div>
                          <div>Temperature: <strong>{weather.tempC}°C</strong> · Wind: <strong>{weather.windKmh} km/h</strong></div>
                        </div>
                      ) : (
                        <p className="text-muted-foreground">Search a location or plan a route to fetch Open-Meteo weather.</p>
                      )}
                    </div>

                    <div className="rounded border border-border p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">Traffic Feed</span>
                        <Badge variant="warning" className="text-[10px]">SIMULATED INCIDENTS</Badge>
                      </div>
                      <label className="flex items-center gap-2"><input type="checkbox" checked={trafficOverlay} onChange={(e) => setTrafficOverlay(e.target.checked)} /> Show live transport tile overlay</label>
                      {trafficIncidents.map((inc) => (
                        <div key={inc.id} className="rounded bg-secondary/40 p-2 text-[11px]">
                          <div className="font-medium">{inc.summary}</div>
                          {inc.delayMin > 0 && <div className="text-warning">Estimated delay: +{inc.delayMin} min</div>}
                        </div>
                      ))}
                    </div>

                    <div className="rounded border border-border p-2.5 space-y-1">
                      <div className="flex items-center gap-1 font-semibold"><AlertTriangle className="size-3.5 text-warning" /> Alerts ({alerts.length})</div>
                      {alerts.length === 0 ? <p className="text-muted-foreground">No active alerts.</p> : alerts.map((a, i) => <div key={i} className="text-[11px] text-muted-foreground">{a}</div>)}
                    </div>
                  </div>
                )}

                {panelTab === "history" && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1 font-semibold"><History className="size-3.5" /> Route History</span>
                      {store.routeHistory.length > 0 && <Button size="sm" variant="ghost" className="h-6 px-2 text-destructive" onClick={store.clearRouteHistory}>Clear</Button>}
                    </div>
                    {store.routeHistory.map((h) => (
                      <button
                        key={h.id}
                        onClick={() => {
                          const loaded = h.waypoints.map((w, idx) => ({ id: `${h.id}-${idx}`, name: w.name, lat: w.lat, lng: w.lng }));
                          setWaypoints(loaded);
                          setMode(h.mode);
                          void calculateRoute(loaded, h.mode);
                        }}
                        className="flex w-full flex-col gap-0.5 rounded border border-border p-2 text-left hover:bg-secondary/50"
                      >
                        <div className="flex items-center justify-between font-medium">
                          <span>{h.mode.toUpperCase()} · {h.distanceKm} km ({h.durationMin}m)</span>
                          <span className="text-[10px] text-muted-foreground">{new Date(h.at).toLocaleDateString()}</span>
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">{h.waypoints.map((w) => w.name).join(" → ")}</div>
                      </button>
                    ))}
                    {store.routeHistory.length === 0 && <p className="text-muted-foreground">Calculated routes are saved here.</p>}
                  </div>
                )}
              </div>
            </aside>
          )}

          {/* Interactive Map Canvas */}
          <div className="relative min-w-0 flex-1">
            <div ref={mapContainerRef} className="h-full w-full" />
            <div className="absolute right-3 top-3 z-[1000] flex flex-wrap gap-1.5 rounded-lg border border-border bg-background/90 p-1.5 shadow-lg backdrop-blur">
              {(["street", "dark", "satellite", "osm"] as BaseLayerId[]).map((l) => (
                <Button key={l} size="sm" variant={baseLayer === l ? "default" : "ghost"} className="h-7 px-2 text-xs capitalize" onClick={() => setBaseLayer(l)}>
                  <Layers className="size-3" /> {l}
                </Button>
              ))}
              <Button size="sm" variant={trafficOverlay ? "default" : "outline"} className="h-7 px-2 text-xs" onClick={() => setTrafficOverlay((v) => !v)}>
                <MapIcon className="size-3" /> Transport
              </Button>
              <Button size="sm" variant={liveGps ? "default" : "outline"} className="h-7 px-2 text-xs" onClick={() => setLiveGps((v) => !v)}>
                <Navigation className="size-3" /> GPS
              </Button>
            </div>
          </div>
        </div>
      )}
    </ToolShell>
  );
}
