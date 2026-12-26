import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Compass,
  Flag,
  Gauge,
  MapPin,
  Navigation,
  ShieldAlert,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { HazardRecord, IndianStateUT, SpeedLimitRecord } from "../types";
import {
  fetchOsrmRoute,
  geocodeIndiaPlace,
  hazardsNearPointApi,
  lookupSpeedLimitApi,
  submitHazardReportApi,
} from "../services/api";
import { haversineMeters, isHazardNearRoute, matchLocalSpeedLimit } from "../utils/geo";
import { LeafletMapView } from "./LeafletMapView";

interface DriverSafetyModuleProps {
  dataMode: "live_api" | "static_seed_fallback";
  selectedState: IndianStateUT | null;
  hazards: HazardRecord[];
  speedLimits: SpeedLimitRecord[];
  authToken: string | null;
  onRefreshData: () => Promise<void>;
}

export function DriverSafetyModule({
  dataMode,
  selectedState,
  hazards,
  speedLimits,
  authToken,
  onRefreshData,
}: DriverSafetyModuleProps) {
  const [destinationQuery, setDestinationQuery] = useState("");
  const [routeInfo, setRouteInfo] = useState<{
    destinationLabel: string;
    distanceKm: number;
    durationMin: number;
    coords: [number, number][];
  } | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routingBusy, setRoutingBusy] = useState(false);

  // Interactive map pin (for routing or hazard reporting)
  const [pickedPin, setPickedPin] = useState<{ lat: number; lon: number } | null>(null);
  const [reportRoadName, setReportRoadName] = useState("");
  const [reportDamageType, setReportDamageType] = useState("pothole");
  const [reportSeverity, setReportSeverity] = useState("moderate");
  const [reportNotes, setReportNotes] = useState("");
  const [reportMsg, setReportMsg] = useState<string | null>(null);
  const [reportBusy, setReportBusy] = useState(false);

  // GPS Monitoring state
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsPosition, setGpsPosition] = useState<{
    lat: number;
    lon: number;
    accuracy: number | null;
    speedKmh: number | null;
    timestamp: number;
  } | null>(null);
  const prevGpsRef = useRef<{ lat: number; lon: number; ts: number } | null>(null);

  // Live backend lookup results when connected to PostGIS
  const [liveMatchedLimit, setLiveMatchedLimit] = useState<SpeedLimitRecord | null>(null);
  const [liveNearbyHazards, setLiveNearbyHazards] = useState<HazardRecord[] | null>(null);

  // Demo Speed Simulation (explicitly labelled for desktop testing)
  const [demoSimActive, setDemoSimActive] = useState(false);
  const [demoSpeedKmh, setDemoSpeedKmh] = useState(55);

  // Alerts & Speech
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const overspeedSinceRef = useRef<number | null>(null);
  const [sustainedOverspeed, setSustainedOverspeed] = useState(false);
  const lastSpokenRef = useRef<{ key: string; at: number } | null>(null);

  const activeLat = gpsPosition?.lat ?? selectedState?.center_lat ?? 28.58;
  const activeLon = gpsPosition?.lon ?? selectedState?.center_lon ?? 77.2;

  const effectiveSpeedKmh = demoSimActive
    ? demoSpeedKmh
    : gpsPosition?.speedKmh ?? null;

  // Query PostGIS spatial lookup endpoints when live API is connected
  useEffect(() => {
    if (dataMode !== "live_api") {
      setLiveMatchedLimit(null);
      setLiveNearbyHazards(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [limitRes, nearRes] = await Promise.all([
          lookupSpeedLimitApi(activeLat, activeLon),
          hazardsNearPointApi(activeLat, activeLon, 25000),
        ]);
        if (!cancelled) {
          setLiveMatchedLimit(limitRes.available ? limitRes.speed_limit : null);
          setLiveNearbyHazards(nearRes);
        }
      } catch {
        if (!cancelled) {
          setLiveMatchedLimit(null);
          setLiveNearbyHazards(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dataMode, activeLat, activeLon]);

  const matchedSpeedLimit = useMemo(() => {
    if (liveMatchedLimit) return liveMatchedLimit;
    const matched = matchLocalSpeedLimit(activeLat, activeLon, speedLimits, 350);
    if (matched) return matched;
    if (demoSimActive && selectedState) {
      return speedLimits.find((s) => s.state_code === selectedState.state_code) || null;
    }
    return null;
  }, [liveMatchedLimit, activeLat, activeLon, speedLimits, demoSimActive, selectedState]);

  const routeHazards = useMemo(() => {
    if (routeInfo) {
      return hazards.filter((h) => isHazardNearRoute(h, routeInfo.coords, 400));
    }
    if (liveNearbyHazards) return liveNearbyHazards;
    return hazards.filter(
      (h) => haversineMeters(activeLat, activeLon, h.latitude, h.longitude) <= 25000
    );
  }, [hazards, routeInfo, liveNearbyHazards, activeLat, activeLon]);

  const approachingHazard = useMemo(() => {
    let nearest: { hazard: HazardRecord; distM: number } | null = null;
    for (const h of hazards) {
      const d = haversineMeters(activeLat, activeLon, h.latitude, h.longitude);
      if (d <= 400 && (!nearest || d < nearest.distM)) {
        nearest = { hazard: h, distM: Math.round(d) };
      }
    }
    return nearest;
  }, [hazards, activeLat, activeLon]);

  function speakAlert(key: string, text: string) {
    if (!voiceEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const now = Date.now();
    if (lastSpokenRef.current && lastSpokenRef.current.key === key && now - lastSpokenRef.current.at < 15000) {
      return;
    }
    lastSpokenRef.current = { key, at: now };
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-IN";
    utter.rate = 1.0;
    window.speechSynthesis.speak(utter);
  }

  useEffect(() => {
    if (effectiveSpeedKmh === null || !matchedSpeedLimit) {
      overspeedSinceRef.current = null;
      setSustainedOverspeed(false);
      return;
    }
    if (effectiveSpeedKmh > matchedSpeedLimit.applicable_speed_limit) {
      if (overspeedSinceRef.current === null) {
        overspeedSinceRef.current = Date.now();
      }
      const timer = setTimeout(() => {
        if (
          overspeedSinceRef.current !== null &&
          Date.now() - overspeedSinceRef.current >= 2800
        ) {
          setSustainedOverspeed(true);
          speakAlert(
            `speed-${matchedSpeedLimit.speed_limit_id}`,
            `Please reduce your speed. The verified speed limit is ${matchedSpeedLimit.applicable_speed_limit} kilometers per hour.`
          );
        }
      }, 3000);
      return () => clearTimeout(timer);
    } else {
      overspeedSinceRef.current = null;
      setSustainedOverspeed(false);
    }
  }, [effectiveSpeedKmh, matchedSpeedLimit, voiceEnabled]);

  useEffect(() => {
    if (approachingHazard) {
      const statusLabel =
        approachingHazard.hazard.verification_status === "verified"
          ? "Verified"
          : "Unverified";
      speakAlert(
        `hazard-${approachingHazard.hazard.issue_id}`,
        `Caution. ${statusLabel} ${approachingHazard.hazard.damage_type.replace(/_/g, " ")} reported ${approachingHazard.distM} meters ahead.`
      );
    }
  }, [approachingHazard, voiceEnabled]);

  useEffect(() => {
    if (!gpsActive) return;
    if (!("geolocation" in navigator)) {
      setGpsError("Browser Geolocation API is not supported on this device.");
      setGpsActive(false);
      return;
    }
    setGpsError(null);
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy, speed } = pos.coords;
        const now = pos.timestamp || Date.now();
        let speedKmh: number | null =
          typeof speed === "number" && Number.isFinite(speed) && speed >= 0
            ? Math.round(speed * 3.6)
            : null;

        if (speedKmh === null && prevGpsRef.current) {
          const dtSec = (now - prevGpsRef.current.ts) / 1000;
          if (dtSec >= 1.5 && accuracy <= 50) {
            const distM = haversineMeters(
              prevGpsRef.current.lat,
              prevGpsRef.current.lon,
              latitude,
              longitude
            );
            speedKmh = Math.round((distM / dtSec) * 3.6);
          }
        }
        prevGpsRef.current = { lat: latitude, lon: longitude, ts: now };
        setGpsPosition({
          lat: latitude,
          lon: longitude,
          accuracy: accuracy ?? null,
          speedKmh,
          timestamp: now,
        });
      },
      (err) => {
        setGpsError(`GPS unavailable (${err.message}).`);
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [gpsActive]);

  async function handlePlanRoute(e: React.FormEvent) {
    e.preventDefault();
    if (!destinationQuery.trim()) return;
    setRoutingBusy(true);
    setRouteError(null);
    try {
      const target = await geocodeIndiaPlace(destinationQuery.trim());
      if (!target) {
        setRouteError("Destination not found in India via OpenStreetMap Nominatim.");
        return;
      }
      const route = await fetchOsrmRoute(activeLat, activeLon, target.lat, target.lon);
      setRouteInfo({
        destinationLabel: target.display_name,
        distanceKm: Number((route.distanceMeters / 1000).toFixed(1)),
        durationMin: Math.round(route.durationSeconds / 60),
        coords: route.coordinatesLatLon,
      });
    } catch (err) {
      setRouteError(err instanceof Error ? err.message : "Failed to compute route.");
    } finally {
      setRoutingBusy(false);
    }
  }

  async function handleRouteToPickedPin() {
    if (!pickedPin) return;
    setRoutingBusy(true);
    setRouteError(null);
    try {
      const route = await fetchOsrmRoute(activeLat, activeLon, pickedPin.lat, pickedPin.lon);
      setRouteInfo({
        destinationLabel: `Map Pin (${pickedPin.lat}, ${pickedPin.lon})`,
        distanceKm: Number((route.distanceMeters / 1000).toFixed(1)),
        durationMin: Math.round(route.durationSeconds / 60),
        coords: route.coordinatesLatLon,
      });
    } catch (err) {
      setRouteError(err instanceof Error ? err.message : "OSRM routing failed.");
    } finally {
      setRoutingBusy(false);
    }
  }

  async function handleSubmitHazardReport(e: React.FormEvent) {
    e.preventDefault();
    setReportMsg(null);
    const lat = pickedPin?.lat ?? gpsPosition?.lat;
    const lon = pickedPin?.lon ?? gpsPosition?.lon;
    if (lat == null || lon == null) {
      setReportMsg("Click on the map or turn on GPS first to attach real coordinates.");
      return;
    }
    if (dataMode !== "live_api") {
      setReportMsg("Connect FastAPI + PostGIS backend (VITE_API_BASE_URL) to persist community reports.");
      return;
    }
    setReportBusy(true);
    try {
      const res = await submitHazardReportApi(
        {
          road_name: reportRoadName.trim(),
          city_name: selectedState?.capital_city,
          state_code: selectedState?.state_code,
          state_name: selectedState?.state_ut_name,
          latitude: lat,
          longitude: lon,
          damage_type: reportDamageType,
          severity: reportSeverity,
          notes: reportNotes.trim() || undefined,
        },
        authToken
      );
      setReportMsg(res.message);
      setReportRoadName("");
      setReportNotes("");
      await onRefreshData();
    } catch (err) {
      setReportMsg(err instanceof Error ? err.message : "Failed to submit report.");
    } finally {
      setReportBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {sustainedOverspeed && matchedSpeedLimit && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-xl border-2 border-red-600 bg-red-50 px-4 py-3 text-red-900 shadow-sm"
        >
          <ShieldAlert className="h-6 w-6 shrink-0 text-red-600" />
          <div className="text-sm font-medium">
            <span className="font-bold">Speed Warning:</span> Please reduce your speed. Active
            corridor limit ({matchedSpeedLimit.validity_status}) is{" "}
            <span className="font-bold">{matchedSpeedLimit.applicable_speed_limit} km/h</span>.
          </div>
        </div>
      )}

      {approachingHazard && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-xl border border-amber-500 bg-amber-50 px-4 py-3 text-amber-950"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
          <div className="text-xs sm:text-sm">
            <span className="font-semibold">
              Hazard Approaching ({approachingHazard.distM} m):
            </span>{" "}
            {approachingHazard.hazard.damage_type.replace(/_/g, " ")} on{" "}
            {approachingHazard.hazard.road_name} — Source:{" "}
            <code>{approachingHazard.hazard.source_type}</code> | Status:{" "}
            <span className="font-semibold">{approachingHazard.hazard.verification_status}</span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-1">
          {/* Speedometer & Verified Limit Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Gauge className="h-4 w-4 text-amber-600" />
                GPS Speed & Limit Monitor
              </h2>
              <button
                type="button"
                onClick={() => setVoiceEnabled((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {voiceEnabled ? (
                  <Volume2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 text-slate-400" />
                )}
                {voiceEnabled ? "Voice On" : "Muted"}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-slate-900 p-3 text-white">
                <div className="text-[11px] uppercase tracking-wide text-slate-400">
                  {demoSimActive ? "Simulated Speed" : "GPS-Estimated Speed"}
                </div>
                <div className="mt-1 text-3xl font-extrabold tabular-nums">
                  {effectiveSpeedKmh !== null ? effectiveSpeedKmh : "--"}
                  <span className="ml-1 text-xs font-normal text-slate-400">km/h</span>
                </div>
                <div className="mt-1 text-[10px] text-amber-300">
                  Not a legally certified speedometer
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] uppercase tracking-wide text-slate-500">
                  Verified Road Limit
                </div>
                {matchedSpeedLimit ? (
                  <>
                    <div className="mt-1 text-3xl font-extrabold text-slate-900 tabular-nums">
                      {matchedSpeedLimit.applicable_speed_limit}
                      <span className="ml-1 text-xs font-normal text-slate-500">km/h</span>
                    </div>
                    <div className="mt-1 text-[10px] text-sky-700">
                      {matchedSpeedLimit.validity_status}
                    </div>
                  </>
                ) : (
                  <div className="mt-2 text-xs font-medium text-slate-600">
                    Verified speed limit unavailable for this road.
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setGpsActive((v) => !v)}
                className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold text-white transition ${
                  gpsActive ? "bg-emerald-600 hover:bg-emerald-700" : "bg-slate-900 hover:bg-slate-800"
                }`}
              >
                {gpsActive ? "Stop Live GPS" : "Start Live GPS"}
              </button>
              <button
                type="button"
                onClick={() => setDemoSimActive((v) => !v)}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                  demoSimActive
                    ? "border-amber-500 bg-amber-50 text-amber-900"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {demoSimActive ? "Exit Demo Speed" : "Demo Speed Test"}
              </button>
            </div>

            {demoSimActive && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 space-y-1">
                <div className="flex justify-between text-xs font-medium text-amber-900">
                  <span>Simulated Speed (Demo Testing Only)</span>
                  <span>{demoSpeedKmh} km/h</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={120}
                  value={demoSpeedKmh}
                  onChange={(e) => setDemoSpeedKmh(Number(e.target.value))}
                  className="w-full accent-amber-600"
                />
              </div>
            )}

            {gpsPosition?.accuracy && gpsPosition.accuracy > 50 && (
              <p className="text-xs text-amber-700">
                Low GPS accuracy ({Math.round(gpsPosition.accuracy)} m); speed calculation paused until signal improves.
              </p>
            )}
            {gpsError && <p className="text-xs text-red-600">{gpsError}</p>}
          </div>

          {/* OSRM Route Search */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Navigation className="h-4 w-4 text-sky-600" />
              India-Wide Route Search (OSM + OSRM)
            </h2>
            <form onSubmit={handlePlanRoute} className="flex gap-2">
              <input
                type="text"
                value={destinationQuery}
                onChange={(e) => setDestinationQuery(e.target.value)}
                placeholder={`Search destination (e.g. ${selectedState?.capital_city || "New Delhi"})`}
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
              />
              <button
                type="submit"
                disabled={routingBusy}
                className="rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {routingBusy ? "..." : "Route"}
              </button>
            </form>
            {pickedPin && (
              <div className="flex items-center justify-between rounded-lg bg-indigo-50 px-2.5 py-2 text-xs text-indigo-900">
                <span>
                  Map Pin: {pickedPin.lat}, {pickedPin.lon}
                </span>
                <button
                  type="button"
                  onClick={handleRouteToPickedPin}
                  className="rounded bg-indigo-600 px-2 py-1 text-[11px] font-semibold text-white"
                >
                  Route to Pin
                </button>
              </div>
            )}
            {routeError && <p className="text-xs text-red-600">{routeError}</p>}
            {routeInfo && (
              <div className="rounded-lg bg-sky-50 p-3 text-xs text-sky-950 space-y-1">
                <div className="font-semibold line-clamp-2">{routeInfo.destinationLabel}</div>
                <div className="flex gap-4 font-medium">
                  <span>Distance: {routeInfo.distanceKm} km</span>
                  <span>Est. Time: {routeInfo.durationMin} min</span>
                </div>
                <button
                  type="button"
                  onClick={() => setRouteInfo(null)}
                  className="text-[11px] underline text-sky-700"
                >
                  Clear Route
                </button>
              </div>
            )}
          </div>

          {/* Community Hazard Report Form */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Flag className="h-4 w-4 text-amber-600" />
              Report Road Hazard (Awaiting Verification)
            </h3>
            <p className="text-[11px] text-slate-500">
              Click anywhere on the map to pin coordinates. Submitted reports remain <code>awaiting_verification</code> until reviewed.
            </p>
            <form onSubmit={handleSubmitHazardReport} className="space-y-2">
              <input
                type="text"
                required
                value={reportRoadName}
                onChange={(e) => setReportRoadName(e.target.value)}
                placeholder="Road Name / Landmark"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={reportDamageType}
                  onChange={(e) => setReportDamageType(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                >
                  <option value="pothole">Pothole</option>
                  <option value="longitudinal_crack">Longitudinal Crack</option>
                  <option value="transverse_crack">Transverse Crack</option>
                  <option value="crocodile_crack">Crocodile Crack</option>
                  <option value="damaged_road_section">Damaged Road Section</option>
                  <option value="waterlogging">Waterlogging</option>
                  <option value="obstruction">Obstruction</option>
                </select>
                <select
                  value={reportSeverity}
                  onChange={(e) => setReportSeverity(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                >
                  <option value="low">Low</option>
                  <option value="moderate">Moderate</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <input
                type="text"
                value={reportNotes}
                onChange={(e) => setReportNotes(e.target.value)}
                placeholder="Optional notes"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={reportBusy}
                className="w-full rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {reportBusy ? "Submitting..." : "Submit Community Report"}
              </button>
              {reportMsg && <p className="text-[11px] text-sky-700">{reportMsg}</p>}
            </form>
          </div>

          {/* Hazards List */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Compass className="h-4 w-4 text-amber-600" />
              Recorded Hazards ({routeHazards.length})
            </h3>
            <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
              {routeHazards.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No recorded hazards along this corridor/radius in current dataset.
                </p>
              ) : (
                routeHazards.map((h) => (
                  <div
                    key={h.issue_id}
                    className="rounded-lg border border-slate-200 p-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-900">{h.road_name}</span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          h.verification_status === "verified"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {h.verification_status}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-slate-600">
                      <MapPin className="h-3 w-3" />
                      {[h.city_name, h.state_name].filter(Boolean).join(", ")} •{" "}
                      {h.damage_type.replace(/_/g, " ")} ({h.severity})
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Source: <code>{h.source_type}</code> | Repair: {h.repair_status}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right Interactive Map */}
        <div className="lg:col-span-2 space-y-2">
          <LeafletMapView
            centerLat={activeLat}
            centerLon={activeLon}
            zoom={routeInfo ? 12 : 11}
            hazards={hazards}
            speedLimits={speedLimits}
            routeCoords={routeInfo?.coords || []}
            driverPos={
              gpsPosition
                ? { lat: gpsPosition.lat, lon: gpsPosition.lon, accuracy: gpsPosition.accuracy }
                : null
            }
            pickedPin={pickedPin}
            onMapClick={(lat, lon) => setPickedPin({ lat, lon })}
            heightClass="h-[460px] lg:h-[720px]"
          />
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 px-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-red-600" /> Verified High/Critical Hazard
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Awaiting Verification
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Repair Confirmed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" /> Clicked Map Pin
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-sky-600" /> Verified/Demo Speed Corridor
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
