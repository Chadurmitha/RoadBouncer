import { APP_CONFIG } from "../config";
import type {
  AccidentRecord,
  AIDetectionRecord,
  AuthUser,
  HazardRecord,
  IndiaSeedBundle,
  IndianStateUT,
  SpeedLimitRecord,
} from "../types";

export interface DataBootstrapResult {
  mode: "live_api" | "static_seed_fallback";
  states: IndianStateUT[];
  hazards: HazardRecord[];
  speedLimits: SpeedLimitRecord[];
  stateAccidents: AccidentRecord[];
  nationalAccidents: AccidentRecord[];
  seedNotice: string;
}

let cachedSeed: IndiaSeedBundle | null = null;

export async function loadStaticSeed(): Promise<IndiaSeedBundle> {
  if (cachedSeed) return cachedSeed;
  const res = await fetch("/data/roadbouncer_india_seed.json");
  if (!res.ok) throw new Error("Failed to load offline India seed dataset.");
  cachedSeed = (await res.json()) as IndiaSeedBundle;
  return cachedSeed;
}

async function apiFetch<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  if (!APP_CONFIG.apiBaseUrl) {
    throw new Error("VITE_API_BASE_URL is not configured.");
  }
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${APP_CONFIG.apiBaseUrl}${path}`, {
    ...options,
    headers,
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.detail || `API error HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function bootstrapIndiaData(): Promise<DataBootstrapResult> {
  const seed = await loadStaticSeed();
  if (!APP_CONFIG.apiBaseUrl) {
    return {
      mode: "static_seed_fallback",
      states: seed.states_uts,
      hazards: seed.hazards,
      speedLimits: seed.speed_limits,
      stateAccidents: seed.state_accidents,
      nationalAccidents: seed.national_accidents,
      seedNotice: seed.provenance_notice,
    };
  }

  try {
    const [statesRes, hazardsRes, limitsRes, accRes] = await Promise.all([
      apiFetch<{ states: IndianStateUT[] }>("/api/states"),
      apiFetch<{ hazards: HazardRecord[] }>("/api/hazards"),
      apiFetch<{ speed_limits: SpeedLimitRecord[] }>("/api/speed-limits"),
      apiFetch<{ records: AccidentRecord[] }>("/api/accidents"),
    ]);

    return {
      mode: "live_api",
      states: statesRes.states.length ? statesRes.states : seed.states_uts,
      hazards: hazardsRes.hazards,
      speedLimits: limitsRes.speed_limits,
      stateAccidents: accRes.records.filter((r) => r.granularity === "state_ut"),
      nationalAccidents: accRes.records.filter((r) => r.granularity === "national"),
      seedNotice: "Connected to live RoadBouncer FastAPI + PostgreSQL/PostGIS backend.",
    };
  } catch {
    return {
      mode: "static_seed_fallback",
      states: seed.states_uts,
      hazards: seed.hazards,
      speedLimits: seed.speed_limits,
      stateAccidents: seed.state_accidents,
      nationalAccidents: seed.national_accidents,
      seedNotice:
        "Backend unreachable; showing verified static India seed (official MoRTH stats + demo fixtures).",
    };
  }
}

export async function geocodeIndiaPlace(query: string): Promise<{
  lat: number;
  lon: number;
  display_name: string;
} | null> {
  const url = `${APP_CONFIG.nominatimBaseUrl}/search?format=jsonv2&countrycodes=in&limit=1&q=${encodeURIComponent(
    query
  )}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const items = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
  if (!items.length) return null;
  return {
    lat: Number(items[0].lat),
    lon: Number(items[0].lon),
    display_name: items[0].display_name,
  };
}

export async function fetchOsrmRoute(
  fromLat: number,
  fromLon: number,
  toLat: number,
  toLon: number
): Promise<{
  distanceMeters: number;
  durationSeconds: number;
  coordinatesLatLon: [number, number][];
}> {
  const url = `${APP_CONFIG.osrmBaseUrl}/route/v1/driving/${fromLon},${fromLat};${toLon},${toLat}?overview=full&geometries=geojson`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`OSRM routing failed (HTTP ${res.status})`);
  const data = await res.json();
  if (!data.routes || !data.routes.length) {
    throw new Error("No driving route returned by OSRM.");
  }
  const route = data.routes[0];
  const coords: [number, number][] = route.geometry.coordinates.map(
    ([lon, lat]: [number, number]) => [lat, lon]
  );
  return {
    distanceMeters: route.distance,
    durationSeconds: route.duration,
    coordinatesLatLon: coords,
  };
}

export async function loginApi(
  email: string,
  password: string
): Promise<{ access_token: string; user: AuthUser }> {
  return apiFetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

export async function registerApi(payload: {
  email: string;
  full_name: string;
  password: string;
  home_state_code?: string;
}): Promise<{ access_token: string; user: AuthUser }> {
  return apiFetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function lookupSpeedLimitApi(
  lat: number,
  lon: number
): Promise<{ available: boolean; speed_limit: SpeedLimitRecord | null }> {
  return apiFetch(`/api/speed-limits/lookup?lat=${lat}&lon=${lon}&radius_m=250`);
}

export async function hazardsNearPointApi(
  lat: number,
  lon: number,
  radiusMeters = 2000
): Promise<HazardRecord[]> {
  const res = await apiFetch<{ hazards: HazardRecord[] }>(
    `/api/hazards/near?lat=${lat}&lon=${lon}&radius_m=${radiusMeters}`
  );
  return res.hazards;
}

export async function submitHazardReportApi(
  payload: {
    road_name: string;
    city_name?: string;
    state_code?: string;
    state_name?: string;
    latitude: number;
    longitude: number;
    damage_type: string;
    severity: string;
    notes?: string;
  },
  token?: string | null
): Promise<{ message: string; hazard: HazardRecord }> {
  return apiFetch(
    "/api/hazards",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    token
  );
}

export async function uploadRoadImageApi(
  formData: FormData,
  token?: string | null
): Promise<AIDetectionRecord> {
  return apiFetch(
    "/api/detections/upload",
    {
      method: "POST",
      body: formData,
    },
    token
  );
}

export async function listDetectionsApi(): Promise<AIDetectionRecord[]> {
  const res = await apiFetch<{ detections: AIDetectionRecord[] }>("/api/detections");
  return res.detections;
}

export async function reviewDetectionApi(
  detectionId: string,
  payload: Record<string, unknown>,
  token: string
): Promise<void> {
  await apiFetch(
    `/api/detections/${detectionId}/review`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    token
  );
}

export async function listUnmetNeedsQueueApi(stateCode?: string): Promise<HazardRecord[]> {
  const qs = stateCode ? `?state_code=${encodeURIComponent(stateCode)}` : "";
  const res = await apiFetch<{ items: HazardRecord[] }>(`/api/unmet-needs/queue${qs}`);
  return res.items;
}

export async function logInspectionApi(
  issueId: string,
  payload: Record<string, unknown>,
  token: string
): Promise<void> {
  await apiFetch(
    `/api/unmet-needs/${issueId}/inspect`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    token
  );
}

export async function logRepairApi(
  issueId: string,
  payload: Record<string, unknown>,
  token: string
): Promise<void> {
  await apiFetch(
    `/api/unmet-needs/${issueId}/repair`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    token
  );
}
