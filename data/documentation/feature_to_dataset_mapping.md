# RoadBouncer – Feature-to-Dataset Mapping (India-Wide)

| Module | Feature | Primary Table(s) / Dataset(s) | Provenance & India-Wide Guardrails |
|--------|---------|-------------------------------|------------------------------------|
| **Driver Safety** | India-Wide Location Selector & Navigation | `indian_states_uts` + `road_segments` (DS-01 OSM / DS-02 PMGSY) + OSRM or Google Routes API | Allows selecting any Indian State/UT or GPS location; uses real OSM road geometry with `© OpenStreetMap contributors (ODbL)`. |
| **Driver Safety** | GPS Speed Monitoring | Browser `navigator.geolocation.watchPosition()` (client-side runtime) | Labelled explicitly as **GPS-estimated speed**, not a legally certified speedometer. |
| **Driver Safety** | Verified Speed-Limit Comparison | `speed_limits` (DS-01 explicit OSM `maxspeed` + DS-06 `demo_verified` multi-state corridors) | Compares speed only when a verified/demo record exists for the active road corridor; otherwise displays `"Verified limit unavailable"`. |
| **Driver Safety** | Visual & Voice Alerts | Web Speech API + React alert banner | Fires only on sustained exceedance of an available limit or spatial proximity (`fn_hazards_near_point`) to verified hazards. |
| **Driver Safety** | Road Hazard Warnings | `road_hazards` (DS-07 multi-state demo + reviewed DS-03/DS-04/community records) | Shows `source_type`, `state_name`/`city_name`, and `verification_status`; unverified reports are never presented as confirmed hazards. |
| **Gov Intelligence** | All-India Dashboard & Coverage View | `vw_india_state_coverage_summary`, `accident_records` (DS-05 all 36 States/UTs), `road_hazards`, `road_segments` | Displays official MoRTH state/UT accident stats alongside explicit per-state data coverage status so unequal coverage is transparent. |
| **Gov Intelligence** | Road Image Upload & AI Detection | `ai_detection_results` + YOLO trained/evaluated on DS-03 (IITM) & DS-04 (RDD2022) | Restricted to supported classes (`pothole`, `longitudinal_crack`, `transverse_crack`, `crocodile_crack`). |
| **Gov Intelligence** | Review, Verification & Unmet Road Needs | `ai_detection_results` -> `road_hazards`, `inspection_records`, `repair_records`, `verification_history` | Surfaces `Needs Inspection`, `Awaiting Verification`, `Repair Status Unknown`, `Inspection Completed`, `Repair Confirmed` across all states. |
| **Gov Intelligence** | Inspection Prioritisation | `vw_unmet_road_needs_queue` | Transparent heuristic decision-support score (0–100); explicitly labelled as **decision support**, not an accident prediction model. |
