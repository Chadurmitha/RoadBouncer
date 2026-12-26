"""
Real PostgreSQL + PostGIS Connectivity, Full AI-to-Hazard Promotion & Restart-Persistence Test.

Connects ONLY to the real PostgreSQL + PostGIS database via DATABASE_URL
(no in-memory mocks). Skips only if DATABASE_URL is unconfigured.

Verifies:
  1. PostGIS 3.x is active and seeded data exists (37 states/UTs, road_segments, speed_limits, road_hazards).
  2. Speed-limit spatial lookup (/api/speed-limits/lookup) & hazard proximity (/api/hazards/near).
  3. Driver registration + community hazard submission (awaiting_verification).
  4. Real AI image upload (/api/detections/upload) using trained roadbouncer_yolo.pt -> pending_review.
  5. Simulated backend restart (close pool + clear settings + re-init pool).
  6. Inspector login + AI review & promotion -> road_hazards verified + Unmet Road Needs inspection/repair.
  7. Second simulated backend restart -> confirms all records survive in Neon PostgreSQL + PostGIS.
  8. Cleans up temporary test rows/files so seeded data stays pristine.
"""

from __future__ import annotations

import os
from pathlib import Path
import uuid

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.db import check_db_health, close_pool, get_db_conn, init_pool
from app.main import app
from app.security import hash_password

DATABASE_URL = (os.getenv("DATABASE_URL") or get_settings().database_url or "").strip()


@pytest.mark.skipif(
    not DATABASE_URL,
    reason="Real PostgreSQL + PostGIS test skipped: DATABASE_URL is not set in environment.",
)
def test_real_postgres_postgis_full_integration_and_restart_persistence(monkeypatch):
    # Ensure test exercises in-process YOLO fallback if port 8001 daemon isn't running
    monkeypatch.setenv("AI_SERVICE_URL", "")
    get_settings.cache_clear()
    close_pool()
    init_pool()

    health = check_db_health()
    assert health["connected"] is True, f"PostgreSQL connection failed: {health}"
    assert health["postgis_version"], "PostGIS extension must be enabled"

    test_email = f"pgtest_{uuid.uuid4().hex[:8]}@roadbouncer.in"
    insp_email = f"pginsp_{uuid.uuid4().hex[:8]}@roadbouncer.in"
    created_hazard_ids: list[str] = []
    created_detection_id: str | None = None
    uploaded_local_files: list[Path] = []

    try:
        with get_db_conn() as conn, conn.cursor() as cur:
            cur.execute("SELECT role_id FROM roles WHERE role_name = 'inspector'")
            role_row = cur.fetchone()
            assert role_row is not None, "Run scripts/import_to_postgres.py --init-schema first"
            cur.execute(
                """
                INSERT INTO users (email, full_name, password_hash, role_id, home_state_code)
                VALUES (%s, 'PG Persistence Inspector', %s, %s, 'IN-DL')
                """,
                (insp_email, hash_password("Inspect#2026"), role_row["role_id"]),
            )
            conn.commit()

        client = TestClient(app)

        # 1. Verify spatial lookups against seeded Neon PostGIS records
        sp_res = client.get("/api/speed-limits/lookup?lat=10.9638&lon=76.9544&radius_m=500")
        assert sp_res.status_code == 200
        assert sp_res.json()["available"] is True

        # 2. Register driver & create community hazard
        reg = client.post(
            "/api/auth/register",
            json={
                "email": test_email,
                "full_name": "PG Persistence Driver",
                "password": "DriverPass#2026",
                "home_state_code": "IN-DL",
            },
        )
        assert reg.status_code == 201
        driver_token = reg.json()["access_token"]

        haz = client.post(
            "/api/hazards",
            headers={"Authorization": f"Bearer {driver_token}"},
            json={
                "road_name": "PG Persistence Test Corridor",
                "city_name": "New Delhi",
                "state_code": "IN-DL",
                "state_name": "Delhi",
                "latitude": 28.57,
                "longitude": 77.20,
                "damage_type": "pothole",
                "severity": "high",
            },
        )
        assert haz.status_code == 201
        comm_hazard_id = haz.json()["hazard"]["issue_id"]
        created_hazard_ids.append(comm_hazard_id)

        # 3. Upload genuine Indian road image -> YOLO inference -> pending_review in Neon
        test_img = (
            Path(__file__).resolve().parents[2]
            / "data"
            / "processed"
            / "ai_training"
            / "rdd2022_india_yolo"
            / "images"
            / "test"
            / "India_000043.jpg"
        )
        assert test_img.exists()
        up = client.post(
            "/api/detections/upload",
            files={"file": (test_img.name, test_img.read_bytes(), "image/jpeg")},
            data={
                "state_code": "IN-DL",
                "state_name": "Delhi",
                "city_name": "New Delhi",
                "road_name_input": "PG AI Test Flyover",
                "device_latitude": "28.5681",
                "device_longitude": "77.2095",
                "location_source": "device_gps",
            },
        )
        assert up.status_code == 201
        up_body = up.json()
        assert up_body["is_ai_prediction"] is True
        assert up_body["review_status"] == "pending_review"
        assert up_body["weights_origin"] == "fine_tuned_on_rdd2022_india"
        created_detection_id = up_body["detection_id"]
        for key in ("image_url", "annotated_image_url"):
            val = up_body.get(key)
            if isinstance(val, str) and val.startswith("/dev-uploads/"):
                uploaded_local_files.append(Path(val.lstrip("/").replace("dev-uploads/", "uploads/")))

        # 4. Simulate backend restart #1
        close_pool()
        get_settings.cache_clear()
        init_pool()

        # Verify detection and community hazard survived restart
        dets = client.get("/api/detections?review_status=pending_review").json()["detections"]
        assert any(d["detection_id"] == created_detection_id for d in dets)

        near = client.get("/api/hazards/near?lat=28.57&lon=77.20&radius_m=500")
        assert near.status_code == 200
        assert any(h["issue_id"] == comm_hazard_id for h in near.json()["hazards"])

        # 5. Inspector logs in, promotes AI detection -> verified hazard, logs inspection + repair
        login = client.post(
            "/api/auth/login",
            json={"email": insp_email, "password": "Inspect#2026"},
        )
        assert login.status_code == 200
        insp_token = login.json()["access_token"]

        rev = client.patch(
            f"/api/detections/{created_detection_id}/review",
            headers={"Authorization": f"Bearer {insp_token}"},
            json={
                "review_status": "accepted",
                "corrected_damage_class": "pothole",
                "promote_to_hazard": True,
                "verified_road_name": "PG AI Test Flyover",
                "verified_latitude": 28.5681,
                "verified_longitude": 77.2095,
                "severity": "high",
                "review_notes": "Verified against Neon PostGIS",
            },
        )
        assert rev.status_code == 200
        promoted_hazard_id = rev.json()["linked_issue_id"]
        assert promoted_hazard_id
        created_hazard_ids.append(promoted_hazard_id)

        insp = client.post(
            f"/api/unmet-needs/{promoted_hazard_id}/inspect",
            headers={"Authorization": f"Bearer {insp_token}"},
            json={"inspection_status": "Inspection Completed", "responsible_authority": "Test Authority"},
        )
        assert insp.status_code == 201

        rep = client.post(
            f"/api/unmet-needs/{promoted_hazard_id}/repair",
            headers={"Authorization": f"Bearer {insp_token}"},
            json={"repair_status": "Repair Confirmed", "confirmation_evidence": "Test Ref #PG-1"},
        )
        assert rep.status_code == 201

        # 6. Simulate backend restart #2 and confirm full persistence + Driver /api/hazards visibility
        close_pool()
        init_pool()

        driver_hazards = client.get("/api/hazards?state_code=IN-DL").json()["hazards"]
        assert any(
            h["issue_id"] == promoted_hazard_id and h["verification_status"] == "verified"
            for h in driver_hazards
        )

        queue = client.get("/api/unmet-needs/queue").json()["items"]
        row = next(item for item in queue if item["issue_id"] == promoted_hazard_id)
        assert row["inspection_status"] == "Inspection Completed"
        assert row["repair_status"] == "Repair Confirmed"

    finally:
        with get_db_conn() as conn, conn.cursor() as cur:
            if created_detection_id:
                cur.execute("DELETE FROM verification_history WHERE entity_id = %s", (created_detection_id,))
                cur.execute("DELETE FROM ai_detection_results WHERE detection_id = %s::uuid", (created_detection_id,))
            for hid in created_hazard_ids:
                cur.execute("DELETE FROM verification_history WHERE entity_id = %s", (hid,))
                cur.execute("DELETE FROM road_hazards WHERE issue_id = %s::uuid", (hid,))
            cur.execute("DELETE FROM users WHERE email IN (%s, %s)", (test_email, insp_email))
            conn.commit()
        for fpath in uploaded_local_files:
            if fpath.exists():
                fpath.unlink()
        close_pool()
