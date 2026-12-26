# RoadBouncer – Deployment Readiness, Environment Audit & Cost Analysis

**Date:** 2026-12-26  
**Status:** Deployment configurations prepared and verified locally; **public cloud deployment has NOT been executed yet** (pending external account credentials and live URL smoke testing).

---

## 1. Required Environment Variables Checklist

### Backend (`backend/` on Render)
| Variable | Purpose | Required for Production | Verified in Code |
|---|---|---|---|
| `APP_ENV` | Set `production` to enforce JWT secret & persistent cloud storage | Yes | `backend/app/config.py` |
| `DATABASE_URL` | Neon / Supabase PostgreSQL + PostGIS SSL URI | Yes | `backend/app/db.py` |
| `JWT_SECRET_KEY` | Strong random HS256 signing secret | Yes | `backend/app/security.py` |
| `CORS_ORIGINS` | Exact deployed Vercel HTTPS origin(s) | Yes | `backend/app/main.py` |
| `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` (or `CLOUDINARY_*`) | Persistent object storage for uploaded & annotated road images | Yes | `backend/app/storage.py` |
| `SUPABASE_STORAGE_BUCKET` | Bucket name (default `roadbouncer-images`) | Yes (if Supabase) | `backend/app/storage.py` |
| `AI_SERVICE_URL` | Deployed Hugging Face Spaces `/infer` endpoint | Yes | `backend/app/routes/ai_detections.py` |
| `MAX_UPLOAD_IMAGE_MB` | Upload size cap (default `10`) | Optional | `backend/app/storage.py` |

### Frontend (`frontend/` on Vercel)
| Variable | Purpose | Required for Production | Verified in Code |
|---|---|---|---|
| `VITE_API_BASE_URL` | Public HTTPS URL of deployed Render FastAPI backend (never `localhost`) | Yes | `frontend/src/config.ts` |
| `VITE_MAP_PROVIDER` | `osm_leaflet` (OpenStreetMap + Leaflet + OSRM; zero API key cost) | Yes | `frontend/src/config.ts` |

### AI Service (`ai_model/` on Hugging Face Spaces)
| Variable | Purpose | Required for Production | Verified in Code |
|---|---|---|---|
| `AI_MODEL_PATH` | Path to mounted weights (`weights/roadbouncer_yolo.pt`) | Yes | `ai_model/server.py` |
| `AI_CONFIDENCE_THRESHOLD` | Detection confidence floor (default `0.25`) | Optional | `ai_model/server.py` |

---

## 2. Public Hosting Requirements, Limitations & Expected Costs

| Layer | Provider | Free-Tier Specs & Limitations | Estimated Cost (Prototype / Growth) |
|---|---|---|---|
| **Frontend PWA** | **Vercel (Hobby)** | `100 GB` bandwidth/mo, global HTTPS CDN, SPA rewrites (`frontend/vercel.json`) | **\$0 / mo** (Hobby); \$20/mo/seat if team/commercial Pro needed |
| **Backend API** | **Render (Web Service)** | Free: `512 MB` RAM, `0.1` CPU, **sleeps after 15 min idle** (~30–60s cold start). Do NOT load PyTorch inside Render free tier. | **\$0 / mo** (Free) or **\$7 / mo** (Starter, always-on `512 MB`) |
| **Database** | **Neon (Free)** or **Supabase (Free)** | **Neon Free:** `1 GB` storage, `100` CU-hrs/mo, native PostGIS, scales to zero after 5 min idle, **never permanently pauses**. **Supabase Free:** `500 MB` DB, pauses after `7` days idle. **Avoid Render Postgres Free** (deletes after `30` days). | **\$0 / mo** (Free); **\$19–\$25 / mo** when scaling beyond free storage/compute |
| **Image Storage** | **Supabase Storage** or **Cloudinary** | **Supabase:** `1 GB` free storage. **Cloudinary:** `25` monthly credits free. Keeps images off ephemeral Render disk. | **\$0 / mo** (Free tier) |
| **AI Inference** | **Hugging Face Spaces (CPU Basic)** | `2` vCPUs, **`16 GB` RAM**, sleeps after extended idle (~48–100 ms/image CPU inference for YOLOv8n once awake). | **\$0 / mo** (CPU Basic); **~\$0.40–\$0.60/hr** if upgraded to T4 GPU |
| **Maps & Routing** | **OSM + Leaflet + OSRM + Nominatim** | Zero API key cost; subject to public OSRM/Nominatim fair-use rate limits (production high-traffic deployments should self-host OSRM or add a commercial routing key). | **\$0 / mo** |

---

## 3. Pre-Deployment Verification Checklist (Before Claiming Public Deployment)
1. Provision Neon/Supabase PostgreSQL + PostGIS and run `python scripts/import_to_postgres.py --init-schema --arterial-only`.
2. Create public/signed image bucket in Supabase Storage (or Cloudinary) and test uploading a JPEG via `POST /api/detections/upload`.
3. Deploy `ai_model/` Space on Hugging Face and verify `GET https://<space>.hf.space/health` reports `model_mode: "yolo_custom_weights"`.
4. Deploy `backend/` on Render using `deployment/render.yaml` and verify `GET https://<api>.onrender.com/health` shows `database.connected: true`, `storage_configured: true`, `ai_service_configured: true`.
5. Deploy `frontend/` on Vercel with `VITE_API_BASE_URL` and test all Driver & Government journeys over HTTPS on mobile and desktop.
