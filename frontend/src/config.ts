/**
 * Runtime configuration derived strictly from Vite environment variables.
 * Never hardcode localhost URLs in production bundles.
 */
export const APP_CONFIG = {
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, ""),
  mapProvider: import.meta.env.VITE_MAP_PROVIDER || "osm_leaflet",
  osrmBaseUrl: "https://router.project-osrm.org",
  nominatimBaseUrl: "https://nominatim.openstreetmap.org",
};
