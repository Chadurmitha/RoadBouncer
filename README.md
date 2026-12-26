# RoadBouncer – India-wide Smart Road Safety & Infrastructure Intelligence System

**Tagline:** *Making Roads Safer for Drivers and Smarter for Authorities*  
**Main Concept:** **Detect. Protect. Improve.** | **Vision:** *The Road Shouldn't Surprise You.*  
**Team:** `infinityLoop` (Chadurmitha A | Rithika Sree V) — Sri Krishna Deemed to be University

---

## Project Overview

RoadBouncer is an **India-wide** connected road-safety and infrastructure-intelligence platform backed by a shared **PostgreSQL + PostGIS** spatial database supporting **all 28 States and 8 Union Territories**:

1. **Driver Safety Module (PWA):** Smart navigation, GPS-estimated speed monitoring, verified road-specific speed-limit comparison, visual & Web Speech voice alerts, and road-hazard warnings along routes anywhere in India where verified data is loaded.
2. **Government Road Intelligence Module:** Multi-state road intelligence dashboard, road image upload, AI road-damage detection (YOLO + OpenCV), human review & verification, transparent inspection prioritisation, and **Unmet Road Needs** lifecycle tracking (`Needs Inspection`, `Awaiting Verification`, `Repair Status Unknown`, `Inspection Completed`, `Repair Confirmed`).

> **Scope & Honesty Notice:** RoadBouncer tracks coverage transparently per state/UT (`indian_states_uts`). The prototype loads genuine official MoRTH accident statistics for all 36 States/UTs, multi-zone OSM corridor extracts across all 6 Geofabrik India zones (7 states/UTs), and explicitly labelled demonstration fixtures. It does **not** claim uniform live hazard coverage on every Indian road, legally certified speedometer accuracy, official government integration, or a built hardware Smart Dashcam.

---

## Repository Structure

```text
RoadBouncer/
├── frontend/                  # React + TypeScript + Vite + Tailwind PWA (Phase 8)
├── backend/                   # Python FastAPI REST API (Phase 8)
├── ai_model/                  # YOLO + OpenCV inference & training docs (Phase 8)
├── data/
│   ├── raw/                   # Preserved original extracts, HTML probes & demo CSVs
│   ├── processed/             # Cleaned GeoJSON, CSV & AI-ready datasets
│   ├── database/              # PostgreSQL + PostGIS SQL schema & migrations (all 36 States/UTs)
│   └── documentation/         # Dataset inventory, quality report, download logs
├── scripts/                   # Reusable India-wide download, cleaning & DB import scripts
├── deployment/                # Cloud architecture & deployment guides
├── .env.example               # Environment variable template (never commit .env)
└── .gitignore
```

---

## Local Setup & Data Pipeline

1. **Copy environment configuration:**
   ```bash
   cp .env.example .env
   ```
2. **Download accessible India-wide datasets & probes (requires Node.js 20+):**
   ```bash
   node scripts/download_datasets.mjs
   # Optional full regional Geofabrik PBF (e.g. northern-zone, southern-zone, eastern-zone, western-zone, central-zone, north-eastern-zone):
   node scripts/download_datasets.mjs --zone=northern-zone
   # Optional full all-India Geofabrik PBF (~1.6 GB):
   node scripts/download_datasets.mjs --india-pbf
   ```
3. **Validate & clean multi-state datasets:**
   ```bash
   node scripts/process_datasets.mjs
   ```
4. **Provision PostgreSQL + PostGIS & import data (requires Python 3.10+):**
   ```bash
   pip install psycopg[binary] python-dotenv
   python scripts/import_to_postgres.py --init-schema
   ```

See [deployment/DEPLOYMENT_ARCHITECTURE.md](deployment/DEPLOYMENT_ARCHITECTURE.md) for cloud hosting details (Vercel + Render + Neon/Supabase + Hugging Face Spaces).
