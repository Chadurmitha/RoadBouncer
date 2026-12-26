# RoadBouncer – Addressing the 2.2 GB Hosted Database Size Limitation

## Why Bulk-Loading All Raw OSM India Data Fails Hosted Free Tiers
- Full Geofabrik `india-latest.osm.pbf` is `~1.6 GB` compressed; expanding every residential lane, footpath, and node across India into PostgreSQL + PostGIS `GIST` indexes exceeds **`2.2 GB`** (and exceeds **Supabase Free 500 MB** and **Neon Free 1 GB**).
- Meanwhile, PMGSY GeoSadak shapefiles and RDD2022 road-damage images add hundreds of MBs to GBs of static GIS and media assets.

---

## RoadBouncer Two-Tier Data Architecture (Zero Dataset Deletion)

All raw & processed datasets remain preserved in `data/raw/` and `data/processed/` (and cloud object storage for archival/AI assets), while the **operational PostgreSQL + PostGIS database** stores only bounded, query-active records:

| Data Layer | Where It Lives | Size Budget | How RoadBouncer Uses It |
|------------|----------------|-------------|-------------------------|
| **1. Operational Records** (`users`, `road_hazards`, `ai_detection_results`, `inspection_records`, `repair_records`, `verification_history`, `speed_limits`, `indian_states_uts`, `accident_records`) | PostgreSQL + PostGIS (`Neon` 1 GB / `Supabase` 500 MB) | **`< 50 MB`** | Real-time transactional reads/writes, spatial proximity warnings, Unmet Road Needs lifecycle, and all-India MoRTH state aggregates. |
| **2. Filtered Arterial Road Corridors** (`road_segments` filtered by `--states` & `--arterial-only`) | PostgreSQL + PostGIS | **`< 150 MB`** | Defaults to arterial classes (`motorway`, `trunk`, `primary`, `secondary`) and optional state/corridor filters so spatial joins stay fast and well under `500 MB` / `1 GB` / `2.2 GB`. |
| **3. Large Static Archives & AI Training Data** (Full Geofabrik `.osm.pbf`, PMGSY full state shapefiles, RDD2022 training images) | Disk (`data/raw/`, `data/processed/`) & Object Storage | **`> 2.2 GB`** (off-DB) | Processed offline via `scripts/`; uploaded inspection photos are stored in **Supabase Storage / Cloudinary**, storing only lightweight URLs + SHA-256 hashes in PostgreSQL. |

---

## Geographic & Road-Class Filtering Commands

```bash
# Default DB-safe arterial import (motorway, trunk, primary, secondary across loaded corridors):
python scripts/import_to_postgres.py --init-schema --arterial-only

# Filter to specific states (e.g., Tamil Nadu + Delhi + Maharashtra):
python scripts/import_to_postgres.py --states=IN-TN,IN-DL,IN-MH --arterial-only

# Cap maximum road segments per import batch:
python scripts/import_to_postgres.py --arterial-only --max-segments=10000
```

## Monitoring Operational Database Size
Query `SELECT * FROM vw_database_storage_budget;` in PostgreSQL to verify total database and per-table footprint (`pg_total_relation_size`) stays safely below your hosting tier cap.
