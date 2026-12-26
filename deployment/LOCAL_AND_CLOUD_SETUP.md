# RoadBouncer – Local Setup & Cloud Deployment Runbook

## 1. Local Setup Prerequisites
- **Node.js 20+** (Verified locally: `v26.14.0`) — data scripts & React/Vite PWA frontend.
- **Python 3.10+** — FastAPI backend, YOLO inference, & PostgreSQL import scripts *(install from python.org or `winget install Python.Python.3.12` on Windows)*.
- **PostgreSQL 15+ with PostGIS 3+** — local Docker (`postgis/postgis:16-3.4`) or hosted **Neon / Supabase** database.

## 2. Installing Dependencies
```bash
# Data scripts use built-in Node.js APIs (zero npm dependencies required)

# Database importer / Backend (once Phase 8 backend is scaffolded):
pip install -r backend/requirements.txt

# Frontend (once Phase 8 frontend is scaffolded):
cd frontend && npm install
```

## 3. Environment Configuration
1. Copy `.env.example` to `.env` (backend/scripts) and `frontend/.env.local` (frontend).
2. Populate `DATABASE_URL`, `JWT_SECRET_KEY`, `CORS_ORIGINS`, `VITE_API_BASE_URL`, and storage credentials (`SUPABASE_*` or `CLOUDINARY_*`).
3. Optional data-collection keys: `ROBOFLOW_API_KEY` (IIT Madras dataset export), `DATA_GOV_API_KEY` (MoRTH API).

## 4. Database Creation (Neon / Supabase)
1. Create a PostgreSQL project on **Neon** (recommended for non-expiring free tier + 1 GB storage + native PostGIS) or **Supabase** (500 MB + built-in Storage).
2. Enable PostGIS (`CREATE EXTENSION IF NOT EXISTS postgis;`).
3. Copy the SSL connection string into `DATABASE_URL`.

## 5. Dataset Importing
```bash
node scripts/download_datasets.mjs
node scripts/process_datasets.mjs
python scripts/import_to_postgres.py --init-schema
```

## 6. Frontend Deployment (Vercel)
- Root directory: `frontend/`
- Build command: `npm run build`
- Output directory: `dist`
- Set `VITE_API_BASE_URL` to your deployed Render backend URL (never `localhost`).
- Include SPA rewrite rule in `frontend/vercel.json` so browser refreshes on `/driver` or `/government` work.

## 7. Backend Deployment (Render)
- Root directory: `backend/`
- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Health check path: `/health`
- Configure `DATABASE_URL`, `CORS_ORIGINS`, `JWT_SECRET_KEY`, `AI_SERVICE_URL`, and object storage env vars in Render dashboard.

## 8. AI Model Hosting (Hugging Face Spaces – CPU Basic)
- Keep `ai_model/` inference separate from the 512 MB Render backend to avoid OOM crashes.
- Deploy a lightweight FastAPI/Gradio inference Space on Hugging Face Spaces (16 GB RAM CPU Basic) and set `AI_SERVICE_URL` on Render.

## 9. Connecting Frontend, Backend & Database
- Vercel (`VITE_API_BASE_URL`) → Render FastAPI (`CORS_ORIGINS` allows Vercel origin) → Neon/Supabase PostGIS (`DATABASE_URL`) + Hugging Face Space (`AI_SERVICE_URL`) + Supabase Storage/Cloudinary.

## 10. Post-Deployment Smoke Verification
- `GET https://<backend>/health` returns `200 OK` and database connectivity status.
- Frontend loads over HTTPS on mobile & desktop, PWA manifest installs, and refresh on subroutes returns `200`.
- Uploading a test road image persists to cloud storage, calls AI inference, and saves a `pending_review` record in `ai_detection_results`.
