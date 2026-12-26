import { useEffect, useRef } from "react";
import L from "leaflet";
import type { HazardRecord, SpeedLimitRecord } from "../types";
import { getSpeedLimitLatLngs } from "../utils/geo";

interface LeafletMapViewProps {
  centerLat: number;
  centerLon: number;
  zoom?: number;
  hazards: HazardRecord[];
  speedLimits?: SpeedLimitRecord[];
  routeCoords?: [number, number][];
  driverPos?: { lat: number; lon: number; accuracy?: number | null } | null;
  pickedPin?: { lat: number; lon: number; label?: string } | null;
  onMapClick?: (lat: number, lon: number) => void;
  heightClass?: string;
}

function hazardColor(h: HazardRecord): string {
  if (h.verification_status !== "verified") return "#f59e0b";
  if (h.repair_status === "Repair Confirmed") return "#10b981";
  if (h.severity === "critical" || h.severity === "high") return "#dc2626";
  return "#ea580c";
}

export function LeafletMapView({
  centerLat,
  centerLon,
  zoom = 12,
  hazards,
  speedLimits = [],
  routeCoords = [],
  driverPos = null,
  pickedPin = null,
  onMapClick,
  heightClass = "h-[420px]",
}: LeafletMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [centerLat, centerLon],
      zoom,
      zoomControl: true,
    });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);
    layersRef.current = L.layerGroup().addTo(map);
    map.on("click", (e: L.LeafletMouseEvent) => {
      if (onMapClickRef.current) {
        onMapClickRef.current(
          Number(e.latlng.lat.toFixed(6)),
          Number(e.latlng.lng.toFixed(6))
        );
      }
    });
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (mapRef.current && routeCoords.length === 0) {
      mapRef.current.setView([centerLat, centerLon], zoom, { animate: true });
    }
  }, [centerLat, centerLon, zoom, routeCoords.length]);

  useEffect(() => {
    const group = layersRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();

    for (const sl of speedLimits) {
      const latLngs = getSpeedLimitLatLngs(sl);
      if (latLngs.length >= 2) {
        L.polyline(latLngs, { color: "#0284c7", weight: 5, opacity: 0.75, dashArray: "6 6" })
          .bindPopup(
            `<div class="text-xs"><strong>${sl.road_name || sl.road_name_override || "Corridor"}</strong><br/>Limit: <b>${sl.applicable_speed_limit} ${sl.unit}</b><br/>Status: <code>${sl.validity_status}</code></div>`
          )
          .addTo(group);
      }
    }

    if (routeCoords.length > 1) {
      const poly = L.polyline(routeCoords, {
        color: "#2563eb",
        weight: 6,
        opacity: 0.85,
      }).addTo(group);
      map.fitBounds(poly.getBounds(), { padding: [36, 36] });
    }

    for (const h of hazards) {
      const color = hazardColor(h);
      L.circleMarker([h.latitude, h.longitude], {
        radius: 8,
        color: "#0f172a",
        weight: 1.5,
        fillColor: color,
        fillOpacity: 0.9,
      })
        .bindPopup(
          `<div class="text-xs space-y-1">
            <div class="font-semibold">${h.road_name}</div>
            <div>${[h.city_name, h.state_name].filter(Boolean).join(", ")}</div>
            <div>Type: <b>${h.damage_type.replace(/_/g, " ")}</b> (${h.severity})</div>
            <div>Source: <code>${h.source_type}</code></div>
            <div>Verification: <b>${h.verification_status}</b></div>
            <div>Inspection: ${h.inspection_status}</div>
            <div>Repair: ${h.repair_status}</div>
          </div>`
        )
        .addTo(group);
    }

    if (pickedPin) {
      L.circleMarker([pickedPin.lat, pickedPin.lon], {
        radius: 8,
        color: "#1e1b4b",
        weight: 2,
        fillColor: "#6366f1",
        fillOpacity: 0.9,
      })
        .bindPopup(pickedPin.label || `Selected Pin (${pickedPin.lat}, ${pickedPin.lon})`)
        .addTo(group);
    }

    if (driverPos) {
      if (driverPos.accuracy && driverPos.accuracy > 0) {
        L.circle([driverPos.lat, driverPos.lon], {
          radius: Math.min(driverPos.accuracy, 500),
          color: "#0ea5e9",
          fillColor: "#38bdf8",
          fillOpacity: 0.15,
          weight: 1,
        }).addTo(group);
      }
      L.circleMarker([driverPos.lat, driverPos.lon], {
        radius: 9,
        color: "#ffffff",
        weight: 3,
        fillColor: "#0284c7",
        fillOpacity: 1,
      })
        .bindPopup("Your GPS Location")
        .addTo(group);
    }
  }, [hazards, speedLimits, routeCoords, driverPos, pickedPin]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded-xl border border-slate-200 shadow-sm overflow-hidden`}
    />
  );
}
