"""Road Hazards & Spatial Proximity Warning Endpoints."""

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field

from app.db import get_db_conn
from app.security import get_optional_user

router = APIRouter(prefix="/api/hazards", tags=["hazards"])

VALID_DAMAGE_TYPES = {
    "pothole",
    "longitudinal_crack",
    "transverse_crack",
    "crocodile_crack",
    "damaged_road_section",
    "waterlogging",
    "obstruction",
}


class CreateHazardReport(BaseModel):
    road_name: str = Field(min_length=2, max_length=250)
    area_name: str | None = None
    city_name: str | None = None
    district_name: str | None = None
    state_code: str | None = None
    state_name: str | None = None
    region_zone: str | None = None
    latitude: float = Field(ge=6.0, le=37.5)
    longitude: float = Field(ge=68.0, le=97.5)
    damage_type: str = Field(pattern="^(pothole|longitudinal_crack|transverse_crack|crocodile_crack|damaged_road_section|waterlogging|obstruction)$")
    severity: str = Field(default="unknown", pattern="^(low|moderate|high|critical|unknown)$")
    notes: str | None = None


@router.get("")
def list_hazards(
    state_code: str | None = None,
    damage_type: str | None = None,
    verification_status: str | None = None,
    inspection_status: str | None = None,
    repair_status: str | None = None,
    include_rejected: bool = False,
) -> dict:
    clauses = []
    params: list = []
    if not include_rejected:
        clauses.append("verification_status <> 'rejected'")
    if state_code:
        clauses.append("state_code = %s")
        params.append(state_code)
    if damage_type:
        clauses.append("damage_type = %s")
        params.append(damage_type)
    if verification_status:
        clauses.append("verification_status = %s")
        params.append(verification_status)
    if inspection_status:
        clauses.append("inspection_status = %s")
        params.append(inspection_status)
    if repair_status:
        clauses.append("repair_status = %s")
        params.append(repair_status)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT issue_id::text, road_name, area_name, city_name, district_name,
                   state_code, state_name, region_zone, latitude, longitude,
                   damage_type, severity, detection_date, source_type,
                   verification_status, inspection_status, repair_status,
                   independent_report_count, priority_score, verification_notes, updated_at
            FROM road_hazards
            {where_sql}
            ORDER BY detection_date DESC
            """,
            params,
        )
        rows = cur.fetchall()
    return {"count": len(rows), "hazards": rows}


@router.get("/near")
def hazards_near_point(
    lat: float = Query(ge=6.0, le=37.5),
    lon: float = Query(ge=68.0, le=97.5),
    radius_m: float = Query(default=1000.0, ge=50.0, le=50000.0),
) -> dict:
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT issue_id::text, road_name, city_name, state_name, damage_type,
                   severity, source_type, verification_status, inspection_status,
                   repair_status, distance_meters
            FROM fn_hazards_near_point(%s, %s, %s)
            """,
            (lon, lat, radius_m),
        )
        rows = cur.fetchall()
    return {"radius_meters": radius_m, "count": len(rows), "hazards": rows}


@router.post("", status_code=status.HTTP_201_CREATED)
def submit_community_hazard_report(
    payload: CreateHazardReport,
    current_user: dict | None = Depends(get_optional_user),
) -> dict:
    # Community reports ALWAYS start awaiting verification (never auto-confirmed)
    user_id = current_user["user_id"] if current_user else None
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO road_hazards (
                road_name, area_name, city_name, district_name,
                state_code, state_name, region_zone,
                latitude, longitude, damage_type, severity,
                source_type, verification_status, inspection_status, repair_status,
                verification_notes, created_by
            )
            VALUES (
                %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                'community_report', 'awaiting_verification',
                'Awaiting Verification', 'Repair Status Unknown', %s, %s::uuid
            )
            RETURNING issue_id::text, road_name, verification_status,
                      inspection_status, repair_status, detection_date
            """,
            (
                payload.road_name.strip(),
                payload.area_name,
                payload.city_name,
                payload.district_name,
                payload.state_code,
                payload.state_name,
                payload.region_zone,
                payload.latitude,
                payload.longitude,
                payload.damage_type,
                payload.severity,
                payload.notes,
                user_id,
            ),
        )
        created = cur.fetchone()
        conn.commit()
    return {
        "message": "Report submitted for verification (not yet a confirmed hazard).",
        "hazard": created,
    }
