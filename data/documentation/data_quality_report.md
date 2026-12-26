# RoadBouncer – India-Wide Data Quality & Coverage Report

Generated: 2026-12-26T04:00:13.120Z

## 1. Multi-Zone OpenStreetMap Road Network Extracts (All 6 Indian Zones)
- **Total Valid Road Segments Exported:** 51579
- **Duplicate Ways Removed:** 0
- **Invalid Geometries Rejected:** 0
- **Segments Missing `name` Tag:** 41468
- **Segments with Explicit OSM `maxspeed` Tag:** 2040

| Region Zone | State / UT | Sample City | Valid Segments | Missing Road Name | Explicit OSM `maxspeed` |
|-------------|------------|-------------|----------------|-------------------|-------------------------|
| Northern | Delhi (IN-DL) | New Delhi | 6941 | 5158 | 425 |
| Western | Maharashtra (IN-MH) | Mumbai | 6135 | 4311 | 110 |
| Southern | Karnataka (IN-KA) | Bengaluru | 7223 | 3945 | 447 |
| Southern | Tamil Nadu (IN-TN) | Coimbatore | 15551 | 14554 | 120 |
| Eastern | West Bengal (IN-WB) | Kolkata | 7096 | 5442 | 819 |
| Central | Madhya Pradesh (IN-MP) | Bhopal | 4863 | 4744 | 48 |
| North-Eastern | Assam (IN-AS) | Guwahati | 3770 | 3314 | 71 |

> **Coverage Transparency:** Prototype road geometry currently covers corridor samples across 7 states/UTs spanning all 6 Geofabrik India zones. Remaining states are seeded in `indian_states_uts` with `road_network_coverage = 'not_loaded'` until zonal PBFs are imported.

## 2. Official MoRTH Accident Statistics (All 36 States & UTs)
- **National Totals (2022–2024):** 3 rows
- **State & UT Breakdown (2022–2023):** 72 rows across **36 States & Union Territories**
- **Spatial Caveat:** Aggregate MoRTH reports contain no crash coordinates; `latitude`/`longitude` remain `NULL`.

## 3. Multi-State Demonstration Hazard Fixtures
- **Valid Cleaned Records:** 7 of 7 (across Delhi, Maharashtra, Karnataka, Tamil Nadu, West Bengal, Madhya Pradesh, and Assam)
- **Invalid Coordinates Rejected:** 0 | **Duplicates Removed:** 0
- **Provenance:** Explicitly labelled `synthetic_demo` — NOT live official hazard coverage.
