# RoadBouncer – Step-by-Step Public Deployment & Neon PostGIS Guide

This guide gives the exact commands and dashboard actions to take RoadBouncer from verified local code to a live public deployment (`\$0 / mo` free tier stack).

---

## 1. Create Free Neon PostgreSQL + PostGIS Database (Required First)
**Why Neon:** Free tier gives `1 GB` storage, `100` CU-hrs/month, native PostGIS, and **never permanently pauses or auto-deletes** (unlike Render Free Postgres which deletes after 30 days).

1. Sign up / log in at https://neon.tech (free, no credit card required).
2. Click **New Project** -> Name: `roadbouncer` -> Postgres `16` -> Region: closest available (e.g., `Singapore` / `aws-ap-southeast-1` or `US East`).
3. Open the **SQL Editor** in Neon and run:
   ```sql
   CREATE EXTENSION IF NOT EXISTS postgis;
   SELECT PostGIS_Version();
   ```
4. In **Connection Details**, copy the pooled or direct SSL connection string (`postgresql://USER:PASSWORD@HOST/neondb?sslmode=require`).
5. Locally, copy `.env.example` to `.env`, set `DATABASE_URL=...`, and initialize the schema + India-wide data (`< 200 MB`, safe under 500 MB / 1 GB / 2.2 GB caps):
   ```powershell
   cd C:\Users\chadu\.gemini\antigravity\scratch\RoadBouncer
   Copy-Item .env.example .env
   # Edit .env to add DATABASE_URL
   $py = "C:\Users\chadu\AppData\Roaming\uv\python\cpython-3.12-windows-x86_64-none\python.exe"
   $env:DATABASE_URL = "<YOUR_NEON_DATABASE_URL>"
   & $py scripts\import_to_postgres.py --init-schema --arterial-only
   ```
6. Verify real database persistence (restart test):
   ```powershell
   cd C:\Users\chadu\.gemini\antigravity\scratch\RoadBouncer\backend
   & $py -m pytest -v tests/test_real_postgres_persistence.py
   ```

---

## 2. Create Persistent Object Storage (Supabase Storage or Cloudinary)
1. **Option A – Supabase Storage (Free 1 GB):** Create a free project at https://supabase.com -> Storage -> New Bucket `roadbouncer-images` (Public bucket for annotated previews, or signed URLs). Copy `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
2. **Option B – Cloudinary (Free 25 credits/mo):** Sign up at https://cloudinary.com and copy `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.

---

## 3. Deploy AI Inference Service (`ai_model/`) on Hugging Face Spaces (`\$0 / mo`)
1. Log in at https://huggingface.co/spaces -> **Create new Space**.
2. SDK: **Docker** -> Hardware: **CPU basic (2 vCPU, 16 GB RAM – Free)**.
3. Upload contents of `ai_model/` (`Dockerfile`, `requirements.txt`, `server.py`, `road_damage_detector.py`, and `weights/roadbouncer_yolo.pt` + `weights/model_metadata.json`).
   *Note: Enable Git LFS on Hugging Face (`git lfs track "*.pt"`) when pushing `roadbouncer_yolo.pt` (`6.5 MB`).*
4. Once Running, verify:
   `https://<your-user>-roadbouncer-ai.hf.space/health`
   and set `AI_SERVICE_URL=https://<your-user>-roadbouncer-ai.hf.space/infer` in Render.

---

## 4. Deploy FastAPI Backend (`backend/`) on Render (`\$0 / mo` Free)
1. Push `RoadBouncer` to a GitHub repository (`.gitignore` already excludes `.env`, `.tools/`, `ai_model/runs/`, and raw multi-MB archives).
2. In https://dashboard.render.com -> **New + -> Blueprint** (or Web Service) pointing to `backend/` (uses `deployment/render.yaml`):
   - Build Command: `pip install -r requirements.txt`
   - Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - Health Check Path: `/health`
3. Set Render Environment Variables:
   - `APP_ENV=production`
   - `DATABASE_URL=<Neon SSL URL>`
   - `JWT_SECRET_KEY=<32+ char random secret>`
   - `CORS_ORIGINS=https://<your-vercel-domain>.vercel.app`
   - `AI_SERVICE_URL=https://<your-user>-roadbouncer-ai.hf.space/infer`
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET=roadbouncer-images` (or `CLOUDINARY_*`)
4. Verify `GET https://<your-render-service>.onrender.com/health` returns `"database":{"connected":true}`, `"storage_configured":true`, `"ai_service_configured":true`.

---

## 5. Deploy Frontend PWA (`frontend/`) on Vercel (`\$0 / mo`)
Either connect the GitHub repo in https://vercel.com (Root Directory: `frontend`, Framework: `Vite`) OR run from CLI after signing in:
```powershell
cd C:\Users\chadu\.gemini\antigravity\scratch\RoadBouncer\frontend
npx.cmd vercel login
npx.cmd vercel env add VITE_API_BASE_URL production   # paste https://<your-render-service>.onrender.com
npx.cmd vercel env add VITE_MAP_PROVIDER production   # paste osm_leaflet
npx.cmd vercel deploy --prod --yes
```
Then update `CORS_ORIGINS` on Render to include the final `https://...vercel.app` URL.
