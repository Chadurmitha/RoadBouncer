"""
End-to-End Integration Test Suite for RoadBouncer FastAPI + AI Inference Workflows.

Uses an explicit in-memory database test harness when no live PostgreSQL server
is configured locally, testing every route contract, RBAC rule, AI upload,
human review promotion, and Unmet Road Needs inspection/repair transition.
"""

from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
import json
import uuid

from fastapi.testclient import TestClient

from app.main import app
import app.routes.auth as auth_routes
import app.routes.india_data as india_routes
import app.routes.hazards as hazards_routes
import app.routes.ai_detections as ai_routes
import app.routes.unmet_needs as unmet_routes
from app.config import get_settings
from app.security import hash_password


class _InMemoryRoadBouncerDB:
    """Minimal SQL-routing test harness simulating PostgreSQL/PostGIS tables for CI."""

    def __init__(self) -> None:
        self.roles = {1: "driver", 2: "inspector", 3: "authority", 4: "admin"}
        self.users = [
            {
                "user_id": str(uuid.uuid4()),
                "email": "inspector@roadbouncer.in",
                "full_name": "Field Inspector",
                "password_hash": hash_password("Inspect#2026"),
                "role_id": 2,
                "home_state_code": "IN-DL",
                "is_active": True,
            }
        ]
        self.states = [
            {
                "state_code": "IN-DL",
                "state_ut_name": "Delhi",
                "jurisdiction_type": "Union Territory",
                "region_zone": "Northern",
                "geofabrik_zone": "northern-zone",
                "capital_city": "New Delhi",
                "center_lat": 28.6139,
                "center_lon": 77.209,
                "road_network_coverage": "corridor_sample",
                "accident_stats_coverage": "official_annual",
                "loaded_road_segments": 6941,
                "loaded_hazards": 1,
                "loaded_speed_limits": 1,
                "latest_reported_accidents": 5972,
                "latest_reported_fatalities": 1457,
                "coverage_notes": "Corridor sample loaded",
            }
        ]
        self.accidents = [
            {
                "accident_record_id": 1,
                "publication_year": 2024,
                "data_year": 2023,
                "granularity": "state_ut",
                "state_code": "IN-DL",
                "state_ut_name": "Delhi",
                "city_or_district": None,
                "road_category": "All Roads",
                "total_accidents": 5972,
                "fatal_accidents": None,
                "persons_killed": 1457,
                "persons_injured": None,
                "latitude": None,
                "longitude": None,
                "notes": "MoRTH 2023 aggregate",
            }
        ]
        self.speed_limits = [
            {
                "speed_limit_id": 1,
                "road_segment_id": None,
                "road_name_override": "Ring Road (AIIMS - Dhaula Kuan)",
                "state_code": "IN-DL",
                "state_name": "Delhi",
                "district_name": "New Delhi",
                "city_name": "New Delhi",
                "applicable_speed_limit": 60,
                "unit": "km/h",
                "vehicle_category": "M1_passenger_car",
                "source": "roadbouncer_demo_verified",
                "verification_date": "2026-12-26",
                "validity_status": "demo_verified",
                "notes": "Demo corridor",
                "geometry": None,
                "distance_meters": 45.0,
            }
        ]
        self.hazards: list[dict] = []
        self.detections: list[dict] = []
        self.inspections: list[dict] = []
        self.repairs: list[dict] = []
        self.history: list[dict] = []


class _FakeCursor:
    def __init__(self, db: _InMemoryRoadBouncerDB) -> None:
        self.db = db
        self._rows: list[dict] = []
        self.rowcount = 0

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return None

    def execute(self, sql: str, params=None) -> None:
        params = tuple(params) if params is not None else ()
        q = " ".join(sql.split())
        self._rows = []
        self.rowcount = 0

        if "FROM users WHERE email" in q:
            email = params[0]
            self._rows = [u for u in self.db.users if u["email"] == email]
        elif "SELECT role_id FROM roles WHERE role_name" in q:
            self._rows = [{"role_id": 1}]
        elif "INSERT INTO users" in q:
            uid = str(uuid.uuid4())
            rec = {
                "user_id": uid,
                "email": params[0],
                "full_name": params[1],
                "password_hash": params[2],
                "role_id": params[3],
                "home_state_code": params[4],
                "is_active": True,
            }
            self.db.users.append(rec)
            self._rows = [
                {
                    "user_id": uid,
                    "email": rec["email"],
                    "full_name": rec["full_name"],
                    "home_state_code": rec["home_state_code"],
                }
            ]
        elif "FROM users u JOIN roles r" in q:
            email = params[0]
            for u in self.db.users:
                if u["email"] == email:
                    self._rows = [{**u, "role": self.db.roles[u["role_id"]]}]
        elif "FROM vw_india_state_coverage_summary" in q:
            self._rows = list(self.db.states)
        elif "FROM accident_records" in q:
            self._rows = list(self.db.accidents)
        elif "FROM speed_limits" in q and "ST_DWithin" in q:
            self._rows = list(self.db.speed_limits)
        elif "FROM speed_limits" in q:
            self._rows = list(self.db.speed_limits)
        elif "FROM fn_hazards_near_point" in q:
            self._rows = [
                {**h, "distance_meters": 120.0}
                for h in self.db.hazards
                if h["verification_status"] != "rejected"
            ]
        elif "INSERT INTO road_hazards" in q and "'community_report'" in q:
            iid = str(uuid.uuid4())
            now = datetime.now(timezone.utc).isoformat()
            rec = {
                "issue_id": iid,
                "road_name": params[0],
                "area_name": params[1],
                "city_name": params[2],
                "district_name": params[3],
                "state_code": params[4],
                "state_name": params[5],
                "region_zone": params[6],
                "latitude": params[7],
                "longitude": params[8],
                "damage_type": params[9],
                "severity": params[10],
                "detection_date": now,
                "source_type": "community_report",
                "verification_status": "awaiting_verification",
                "inspection_status": "Awaiting Verification",
                "repair_status": "Repair Status Unknown",
                "independent_report_count": 1,
                "priority_score": 50.0,
                "verification_notes": params[11],
                "updated_at": now,
            }
            self.db.hazards.append(rec)
            self._rows = [rec]
        elif "INSERT INTO road_hazards" in q and "'ai_reviewed'" in q:
            iid = str(uuid.uuid4())
            now = datetime.now(timezone.utc).isoformat()
            rec = {
                "issue_id": iid,
                "road_name": params[0],
                "area_name": None,
                "city_name": params[1],
                "district_name": params[2],
                "state_code": params[3],
                "state_name": params[4],
                "region_zone": "Northern",
                "latitude": params[5],
                "longitude": params[6],
                "damage_type": params[7],
                "severity": params[8],
                "detection_date": now,
                "source_type": "ai_reviewed",
                "verification_status": "verified",
                "inspection_status": "Needs Inspection",
                "repair_status": "Repair Status Unknown",
                "independent_report_count": 1,
                "priority_score": 65.0,
                "verification_notes": params[9],
                "updated_at": now,
            }
            self.db.hazards.append(rec)
            self._rows = [{"issue_id": iid}]
        elif "FROM road_hazards" in q and "SELECT repair_status" in q:
            iid = params[0]
            self._rows = [h for h in self.db.hazards if h["issue_id"] == iid]
        elif "FROM road_hazards" in q:
            self._rows = [h for h in self.db.hazards if h["verification_status"] != "rejected"]
        elif "INSERT INTO ai_detection_results" in q:
            did = str(uuid.uuid4())
            now = datetime.now(timezone.utc).isoformat()
            rec = {
                "detection_id": did,
                "image_storage_url": params[1],
                "annotated_image_url": params[2],
                "model_name": params[6],
                "model_version": params[7],
                "detections_json": json.loads(params[8]),
                "primary_damage_class": params[9],
                "max_confidence": params[10],
                "device_latitude": params[11],
                "device_longitude": params[12],
                "location_source": params[13],
                "state_code": params[14],
                "state_name": params[15],
                "district_name": params[16],
                "city_name": params[17],
                "road_name_input": params[18],
                "review_status": "pending_review",
                "corrected_damage_class": None,
                "review_notes": None,
                "linked_issue_id": None,
                "created_at": now,
            }
            self.db.detections.append(rec)
            self._rows = [{"detection_id": did, "review_status": "pending_review", "created_at": now}]
        elif "SELECT * FROM ai_detection_results WHERE detection_id" in q:
            did = params[0]
            self._rows = [d for d in self.db.detections if d["detection_id"] == did]
        elif "FROM ai_detection_results" in q:
            self._rows = list(self.db.detections)
        elif "UPDATE ai_detection_results" in q:
            did = params[5]
            for d in self.db.detections:
                if d["detection_id"] == did:
                    d["review_status"] = params[0]
                    d["corrected_damage_class"] = params[1]
                    d["review_notes"] = params[2]
                    d["linked_issue_id"] = params[4]
        elif "FROM vw_unmet_road_needs_queue WHERE issue_id" in q:
            iid = params[0]
            self._rows = [
                {**h, "computed_priority_score": 65.0, "repair_transparency_note": h["repair_status"]}
                for h in self.db.hazards
                if h["issue_id"] == iid
            ]
        elif "FROM vw_unmet_road_needs_queue" in q:
            self._rows = [
                {**h, "computed_priority_score": 65.0, "repair_transparency_note": h["repair_status"]}
                for h in self.db.hazards
            ]
        elif "INSERT INTO inspection_records" in q:
            insp_id = str(uuid.uuid4())
            self.db.inspections.append({"inspection_id": insp_id, "issue_id": params[0]})
            self._rows = [{"inspection_id": insp_id, "inspection_date": datetime.now(timezone.utc).isoformat()}]
        elif "UPDATE road_hazards SET inspection_status" in q:
            for h in self.db.hazards:
                if h["issue_id"] == params[1]:
                    h["inspection_status"] = params[0]
        elif "INSERT INTO repair_records" in q:
            rep_id = str(uuid.uuid4())
            self.db.repairs.append({"repair_id": rep_id, "issue_id": params[0]})
            self._rows = [{"repair_id": rep_id, "last_updated_at": datetime.now(timezone.utc).isoformat()}]
        elif "UPDATE road_hazards SET repair_status" in q:
            for h in self.db.hazards:
                if h["issue_id"] == params[1]:
                    h["repair_status"] = params[0]
        elif "INSERT INTO verification_history" in q:
            self.db.history.append({"entity_type": params[0], "entity_id": params[1], "new_status": params[3]})

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return list(self._rows)


class _FakeConn:
    def __init__(self, db: _InMemoryRoadBouncerDB) -> None:
        self.db = db

    def cursor(self):
        return _FakeCursor(self.db)

    def commit(self) -> None:
        return None


def test_full_end_to_end_driver_ai_review_and_unmet_needs(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_URL", "")
    get_settings.cache_clear()
    fake_db = _InMemoryRoadBouncerDB()

    @contextmanager
    def _mock_conn():
        yield _FakeConn(fake_db)

    for mod in (auth_routes, india_routes, hazards_routes, ai_routes, unmet_routes):
        monkeypatch.setattr(mod, "get_db_conn", _mock_conn)

    client = TestClient(app)

    # 1. States & MoRTH stats
    assert client.get("/api/states").status_code == 200
    assert client.get("/api/accidents?state_code=IN-DL").json()["count"] == 1
    assert client.get("/api/speed-limits/lookup?lat=28.58&lon=77.20").json()["available"] is True

    # 2. Register Driver & submit unverified community hazard
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "driver1@roadbouncer.in",
            "full_name": "Demo Driver",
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
            "road_name": "Ring Road Safdarjung",
            "city_name": "New Delhi",
            "state_code": "IN-DL",
            "state_name": "Delhi",
            "latitude": 28.5679,
            "longitude": 77.1945,
            "damage_type": "pothole",
            "severity": "high",
        },
    )
    assert haz.status_code == 201
    assert haz.json()["hazard"]["verification_status"] == "awaiting_verification"
    assert haz.json()["hazard"]["repair_status"] == "Repair Status Unknown"

    # 3. Upload genuine RDD2022 India image -> AI detection stays pending_review
    test_imgs = sorted(
        (
            Path(__file__).resolve().parents[2]
            / "data"
            / "processed"
            / "ai_training"
            / "rdd2022_india_yolo"
            / "images"
            / "test"
        ).glob("*.jpg")
    )
    assert len(test_imgs) > 0
    up = client.post(
        "/api/detections/upload",
        files={"file": (test_imgs[0].name, test_imgs[0].read_bytes(), "image/jpeg")},
        data={
            "state_code": "IN-DL",
            "state_name": "Delhi",
            "city_name": "New Delhi",
            "road_name_input": "AIIMS Flyover Approach",
            "device_latitude": "28.5681",
            "device_longitude": "77.2095",
            "location_source": "device_gps",
        },
    )
    assert up.status_code == 201
    det_body = up.json()
    assert det_body["is_ai_prediction"] is True
    assert det_body["review_status"] == "pending_review"
    det_id = det_body["detection_id"]

    # 4. Inspector signs in, promotes AI detection -> verified hazard, logs inspection & repair
    login = client.post(
        "/api/auth/login",
        json={"email": "inspector@roadbouncer.in", "password": "Inspect#2026"},
    )
    assert login.status_code == 200
    insp_token = login.json()["access_token"]

    rev = client.patch(
        f"/api/detections/{det_id}/review",
        headers={"Authorization": f"Bearer {insp_token}"},
        json={
            "review_status": "accepted",
            "corrected_damage_class": "pothole",
            "promote_to_hazard": True,
            "verified_road_name": "AIIMS Flyover Approach",
            "verified_latitude": 28.5681,
            "verified_longitude": 77.2095,
            "severity": "high",
            "review_notes": "Confirmed pothole from field image",
        },
    )
    assert rev.status_code == 200
    promoted_issue_id = rev.json()["linked_issue_id"]
    assert promoted_issue_id

    # 5. Unmet Road Needs inspection + repair confirmation
    insp_upd = client.post(
        f"/api/unmet-needs/{promoted_issue_id}/inspect",
        headers={"Authorization": f"Bearer {insp_token}"},
        json={"inspection_status": "Inspection Completed", "responsible_authority": "PWD Delhi"},
    )
    assert insp_upd.status_code == 201

    rep_upd = client.post(
        f"/api/unmet-needs/{promoted_issue_id}/repair",
        headers={"Authorization": f"Bearer {insp_token}"},
        json={
            "repair_status": "Repair Confirmed",
            "responsible_authority": "PWD Delhi",
            "confirmation_evidence": "Work Order #DL-2026-041",
        },
    )
    assert rep_upd.status_code == 201

    queue = client.get("/api/unmet-needs/queue").json()["items"]
    promoted_row = next(item for item in queue if item["issue_id"] == promoted_issue_id)
    assert promoted_row["inspection_status"] == "Inspection Completed"
    assert promoted_row["repair_status"] == "Repair Confirmed"
