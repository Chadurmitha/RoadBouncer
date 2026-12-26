# RoadBouncer – Deployment-Ready Architecture & Provider Evaluation

Following the cloud-first, zero-hardcoded-localhost deployment philosophy used in **VILAM**, RoadBouncer separates **Frontend**, **Backend API**, **Database**, **Object Storage**, and **AI Inference** so each layer runs on free or low-cost cloud infrastructure without tying the application to a developer's local machine.

---

## 1. Architecture Overview

```text
[Driver / Authority Browser (PWA)]
   │  HTTPS (VITE_API_BASE_URL)
   ▼
[Vercel – React + TypeScript + Vite PWA]
   │  REST / JSON / Multipart Upload
   ▼
[Render Web Service – FastAPI Backend]
   ├──► [Neon or Supabase PostgreSQL + PostGIS]  (Spatial & relational state)
   ├──► [Supabase Storage or Cloudinary]          (Persistent road image & annotated image storage)
   └──► [Hugging Face Spaces (CPU) / ONNX Module] (YOLO road-damage inference)
```

---

## 2. Hosting & Service Comparison (Verified Free-Tier Constraints)

### A. Frontend Hosting: **Vercel (Recommended)**
- **Capabilities:** Global CDN, automatic SPA/PWA builds (`npm run build`), HTTPS, environment variables (`VITE_API_BASE_URL`), `vercel.json` rewrite rules for client-side routing.
- **Caveats:** Do NOT store large datasets or YOLO weights inside `frontend/public/`. Static JSON/GeoJSON shipped to Vercel should stay small (< 3 MB for Workbox PWA precache).

### B. Backend API Hosting: **Render (Recommended for FastAPI)**
- **Capabilities:** Native Python / `uvicorn` web services, `/health` endpoint checks, managed TLS and CORS env vars.
- **Free-Tier Limitations:** **512 MB RAM**, ~0.1 shared CPU, **spins down after 15 minutes of inactivity** (30–60s cold-start on next request).
- **Critical Design Impact:** **Do NOT load full PyTorch + Ultralytics inside the 512 MB Render free container**, as PyTorch + model weights easily consume 300–450 MB at idle and risk OOM crashes during inference. Keep the Render FastAPI backend lightweight and forward image inference to a dedicated AI service (or use a lightweight ONNX Runtime CPU path only if memory is verified under 350 MB).

### C. Database Hosting: **Neon PostgreSQL vs. Supabase PostgreSQL**
Both providers natively support **PostGIS** (`CREATE EXTENSION IF NOT EXISTS postgis;`).

| Provider | PostGIS Support | Free Storage | Sleep / Expiration Behaviour | Recommendation |
|----------|-----------------|--------------|----------------------------|----------------|
| **Neon** | Yes (native) | 1 GB / project | Scales to zero after 5 min idle (~1–2s cold start); **never permanently pauses or expires** | **Primary choice** for persistent hackathon/prototype PostgreSQL + PostGIS |
| **Supabase** | Yes (one-click / SQL) | 500 MB / project | **Pauses entire project after 7 days of inactivity** (manual un-pause required) | Great alternative if also using **Supabase Storage** and **Supabase Auth** |
| **Render Postgres** | Yes | 1 GB | **Free DB expires and deletes after 30 days** | Avoid for persistent deployments |

### D. Persistent Image Storage: **Supabase Storage or Cloudinary**
- Never store uploaded road inspection images on Render's ephemeral local filesystem (files are lost on every restart/redeploy).
- **Supabase Storage:** ~1 GB free S3-compatible bucket; pairs cleanly with SQL metadata.
- **Cloudinary:** Generous free media tier with automatic image resizing/format optimization before AI inference.

### E. AI Model Hosting: **Hugging Face Spaces (CPU Basic – 16 GB RAM)**
- **Free Tier Specs:** 2 vCPUs, **16 GB RAM** (no GPU on free tier).
- **Why Separate:** 16 GB RAM comfortably hosts Ultralytics YOLO + OpenCV on CPU (~200–800 ms per image), avoiding Render's 512 MB OOM risk.
- **Caveats:** Spaces sleep after extended inactivity; client and FastAPI backend must handle timeouts gracefully and allow manual fallback review when the AI service is waking up.

---

## 3. Security & Reliability Checklist
1. Never commit `.env` files or API keys (`ROBOFLOW_API_KEY`, `DATA_GOV_API_KEY`, `DATABASE_URL`, `JWT_SECRET_KEY`).
2. Enforce image upload MIME validation (`image/jpeg`, `image/png`, `image/webp`) and max file size (`MAX_UPLOAD_IMAGE_MB=10`).
3. Role-based access control (`driver`, `inspector`, `authority`, `admin`) on review, verification, inspection, and repair endpoints.
4. Restrict `CORS_ORIGINS` to local dev (`http://localhost:5173`) and the deployed Vercel URL.
5. Never expose `DATABASE_URL` or service-role storage keys to `VITE_*` frontend variables.

---

## 4. Backup & Restore Commands (PostgreSQL + PostGIS)
```bash
# Backup schema + data
pg_dump "$DATABASE_URL" --format=custom --no-owner --file=roadbouncer_backup.dump

# Restore into a fresh PostGIS-enabled database
psql "$DATABASE_URL" -c "CREATE EXTENSION IF NOT EXISTS postgis;"
pg_restore --dbname="$DATABASE_URL" --no-owner --clean --if-exists roadbouncer_backup.dump
```
