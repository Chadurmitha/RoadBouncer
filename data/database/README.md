# RoadBouncer – PostgreSQL + PostGIS Database Guide (India-Wide)

## Schema Files (Run in Order)
1. `001_initial_schema.sql` — Extensions (`postgis`, `pgcrypto`), `indian_states_uts` (all 28 States + 8 UTs + `IN-ALL`), `data_sources`, `roles`, `users`, `road_segments`, `speed_limits`, `road_hazards`, `accident_records`, `ai_detection_results`, `inspection_records`, `repair_records`, and `verification_history` with spatial `GIST` indexes.
2. `002_seed_roles_and_sources.sql` — Seeds all 36 Indian States & UTs with region zones, Geofabrik zone mappings, default coordinates, and transparent coverage statuses, plus RBAC roles and `data_sources`.
3. `003_views_and_functions.sql` — Creates `vw_unmet_road_needs_queue`, `vw_india_state_coverage_summary`, and `fn_hazards_near_point()` for any coordinate across India.

## Applying Migrations & Importing Data
```bash
export DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/roadbouncer?sslmode=require"
python scripts/import_to_postgres.py --init-schema
```
