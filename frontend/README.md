# RoadBouncer – Frontend PWA (`frontend/`)

React + TypeScript + Vite + Tailwind CSS + OpenStreetMap / Leaflet / OSRM Progressive Web App.

## Environment Variables
Create `frontend/.env.local` (or set in Vercel):
```env
VITE_API_BASE_URL=https://your-backend.onrender.com
VITE_MAP_PROVIDER=osm_leaflet
```
When `VITE_API_BASE_URL` is omitted or unreachable, the app falls back to the compact offline-ready India-wide dataset (`public/data/roadbouncer_india_seed.json`) and explicitly badges itself as *Static India Seed (Offline Ready)*.

## Local Commands
```bash
npm install
npm run dev
npm run build
```
