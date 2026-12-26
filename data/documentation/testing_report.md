# RoadBouncer – Testing, Validation & Limitations Report

**Date:** 2026-12-26  
**Team:** infinityLoop (Chadurmitha A | Rithika Sree V)  
**Scope:** End-to-End Integration Verification (Neon PostgreSQL + PostGIS, FastAPI, Fine-Tuned YOLOv8n AI, React/Vite PWA)

---

## 1. Executed & Passing Verification Results

| Test / Check | Target | Observed Result |
|---|---|---|
| **Neon PostgreSQL + PostGIS Connectivity & Restart Persistence** | `backend/tests/test_real_postgres_persistence.py` | **PASSED** (`PostGIS 3.6 USE_GEOS=1 USE_PROJ=1 USE_STATS=1`, `psycopg_pool`): Verified spatial lookups (`/api/speed-limits/lookup`, `/api/hazards/near`), driver registration, community hazard submission, real `roadbouncer_yolo.pt` image upload (`pending_review`), backend pool close/re-init (simulating restart #1), inspector review & promotion to `road_hazards`, inspection & repair confirmation, and backend pool close/re-init (restart #2) + cleanup. |
| **Backend API Contracts & AI Inference** | `backend/tests/test_api_contracts.py` | **PASSED (`5/5`)**: `/health`, PBKDF2 auth, RBAC `403`, invalid MIME `400`, fine-tuned `yolo_custom_weights` inference `/infer` `200` on `RDD2022_India` image. |
| **In-Memory E2E Harness** | `backend/tests/test_e2e_workflow.py` | **PASSED (`1/1`)**: Simulated SQL harness verification (`7/7` total pytest tests passing). |
| **Live Browser E2E Integration (`5173 -> 8000 -> 8001 -> Neon`)** | Automated Browser QA (`ca86f476`) | **PASSED**: Confirmed `Live PostGIS API` badge, `IN-DL` `60 km/h` `demo_verified` speed warning at `85 km/h`, `IN-KL` missing speed-limit message, OSRM routing (`India Gate, New Delhi`), inspector login, `India_000043.jpg` upload -> `RoadBouncer-YOLOv8n-RDD2022` (`pothole`, `37%`, `pending_review`, annotated image preview), `Accept & Publish Verified Hazard`, `Inspection Completed` -> `Repair Confirmed`, Driver map green marker popup, and `390x844` mobile layout (`0` horizontal overflow). |
| **Post-Browser Bug Fixes Verified** | `ai_detections.py`, `GovernmentModule.tsx`, `DriverSafetyModule.tsx` | Fixed review drawer pre-filling `road_name_input`/`device_latitude`/`device_longitude` from `/api/detections/upload`, and expanded Driver live `/api/hazards/near` query radius from `5,000 m` to `25,000 m` so city hazards > 5 km from a state capital center appear in `Recorded Hazards`. |
| **Frontend Typecheck & Vite PWA Build** | `npm.cmd run build` (`tsc -b && vite build`) | **PASSED**: `0` TypeScript errors, `1,590` modules transformed, `dist/sw.js` generated (`9` precached entries / `498.61 KiB`). |
| **Data & Security Static Assertions** | `node scripts/test_geo_and_data.mjs` | **PASSED (`6/6`)**: `36` States/UTs, all `6` zones, India coordinate bounds, Haversine checks, zero hardcoded `http://localhost` URLs in `frontend/src/`. |

---

## 2. Current Database & Deployment Status

* **Neon PostgreSQL + PostGIS:** Connected and seeded (`37` rows in `indian_states_uts`, `1,000` `road_segments`, `7` `speed_limits`, `7` `road_hazards`, `0` `accident_records` pending source validation).
* **Public Cloud Deployment (Vercel / Render / Hugging Face Spaces):** **Not yet deployed publicly** because CLI/dashboard credentials for Vercel (`Logged out / HTTP 403`), GitHub (`gh` not installed / no remote), Render, Hugging Face, and Supabase Storage/Cloudinary are not provisioned on this machine.
* **Object Storage:** Currently uses `/dev-uploads` in `development`; **production** (`APP_ENV=production`) strictly requires `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` or `CLOUDINARY_*` (otherwise rejects with `503` rather than silently using ephemeral container disk).
