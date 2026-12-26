import type { HazardRecord, SpeedLimitRecord } from "../types";

const EARTH_RADIUS_M = 6_371_000;

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function pointToSegmentMeters(
  pLat: number,
  pLon: number,
  aLat: number,
  aLon: number,
  bLat: number,
  bLon: number
): number {
  // Local equirectangular projection accurate for short corridor distances (< 50 km)
  const cosLat = Math.cos((pLat * Math.PI) / 180);
  const mPerDegLat = 111_132;
  const mPerDegLon = 111_320 * cosLat;

  const px = (pLon - aLon) * mPerDegLon;
  const py = (pLat - aLat) * mPerDegLat;
  const bx = (bLon - aLon) * mPerDegLon;
  const by = (bLat - aLat) * mPerDegLat;

  const lenSq = bx * bx + by * by;
  if (lenSq === 0) return Math.hypot(px, py);
  const t = Math.max(0, Math.min(1, (px * bx + py * by) / lenSq));
  return Math.hypot(px - t * bx, py - t * by);
}

export function isHazardNearRoute(
  hazard: HazardRecord,
  routeCoordsLatLon: [number, number][],
  thresholdMeters = 350
): boolean {
  if (routeCoordsLatLon.length < 2) return false;
  for (let i = 0; i < routeCoordsLatLon.length - 1; i++) {
    const [aLat, aLon] = routeCoordsLatLon[i];
    const [bLat, bLon] = routeCoordsLatLon[i + 1];
    if (
      pointToSegmentMeters(hazard.latitude, hazard.longitude, aLat, aLon, bLat, bLon) <=
      thresholdMeters
    ) {
      return true;
    }
  }
  return false;
}

export function getSpeedLimitLatLngs(s: SpeedLimitRecord): [number, number][] {
  if (s.geometry?.type === "LineString" && Array.isArray(s.geometry.coordinates)) {
    return s.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
  }
  if (
    s.start_lat !== undefined &&
    s.start_lon !== undefined &&
    s.end_lat !== undefined &&
    s.end_lon !== undefined
  ) {
    return [
      [s.start_lat, s.start_lon],
      [s.end_lat, s.end_lon],
    ];
  }
  return [];
}

export function matchLocalSpeedLimit(
  lat: number,
  lon: number,
  limits: SpeedLimitRecord[],
  thresholdMeters = 250
): SpeedLimitRecord | null {
  let best: { item: SpeedLimitRecord; dist: number } | null = null;
  for (const s of limits) {
    const pts = getSpeedLimitLatLngs(s);
    for (let i = 0; i < pts.length - 1; i++) {
      const [aLat, aLon] = pts[i];
      const [bLat, bLon] = pts[i + 1];
      const dist = pointToSegmentMeters(lat, lon, aLat, aLon, bLat, bLon);
      if (dist <= thresholdMeters && (!best || dist < best.dist)) {
        best = { item: s, dist };
      }
    }
  }
  return best ? best.item : null;
}

export function computePriorityScore(h: HazardRecord): number {
  if (typeof h.computed_priority_score === "number") return h.computed_priority_score;
  const sev =
    h.severity === "critical"
      ? 40
      : h.severity === "high"
      ? 30
      : h.severity === "moderate"
      ? 20
      : h.severity === "low"
      ? 10
      : 15;
  const reports = Math.min(25, (h.independent_report_count || 1) * 5);
  const ver =
    h.verification_status === "verified"
      ? 20
      : h.verification_status === "awaiting_verification"
      ? 10
      : h.verification_status === "needs_more_evidence"
      ? 8
      : 0;
  const insp =
    h.inspection_status === "Needs Inspection"
      ? 15
      : h.inspection_status === "Awaiting Verification"
      ? 10
      : 0;
  return Math.min(100, sev + reports + ver + insp);
}
