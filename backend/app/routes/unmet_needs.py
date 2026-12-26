"""Unmet Road Needs & Inspection Prioritisation Endpoints."""

import json
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.db import get_db_conn
from app.security import require_roles

router = APIRouter(prefix="/api/unmet-needs", tags=["unmet-road-needs"])


@router.get("/queue")
def get_unmet_road_needs_queue(
    state_code: str | None = None,
    inspection_status: str | None = None,
    repair_status: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
) -> dict:
    clauses = []
    params: list = []
    if state_code:
        clauses.append("state_code = %s")
        params.append(state_code)
    if inspection_status:
        clauses.append("inspection_status = %s")
        params.append(inspection_status)
    if repair_status:
        clauses.append("repair_status = %s")
        params.append(repair_status)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    params.append(limit)
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT issue_id::text, road_name, area_name, city_name, district_name,
                   state_code, state_name, region_zone, latitude, longitude,
                   damage_type, severity, source_type, verification_status,
                   inspection_status, repair_status, independent_report_count,
                   detection_date, computed_priority_score, repair_transparency_note,
                   updated_at
            FROM vw_unmet_road_needs_queue
            {where_sql}
            LIMIT %s
            """,
            params,
        )
        rows = cur.fetchall()

    return {
        "scoring_disclaimer": (
            "Priority scores are transparent decision-support heuristics based on severity, "
            "independent reports, verification status, and inspection backlog — NOT a validated "
            "accident prediction model."
        ),
        "repair_disclaimer": (
            "'Repair Status Unknown' indicates missing repair confirmation records and does NOT "
            "prove authority neglect or that a repair has not occurred."
        ),
        "count": len(rows),
        "items": rows,
    }


class InspectionUpdateRequest(BaseModel):
    inspection_status: str = Field(
        pattern="^(Needs Inspection|Awaiting Verification|Inspection Completed)$"
    )
    responsible_authority: str | None = None
    inspection_notes: str | None = None
    evidence_url: str | None = None


@router.post("/{issue_id}/inspect", status_code=status.HTTP_201_CREATED)
def log_inspection(
    issue_id: str,
    payload: InspectionUpdateRequest,
    user: dict = Depends(require_roles("inspector", "authority", "admin")),
) -> dict:
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT issue_id, inspection_status, computed_priority_score
            FROM vw_unmet_road_needs_queue
            WHERE issue_id = %s::uuid
            """,
            (issue_id,),
        )
        existing = cur.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Road hazard issue not found.")

        cur.execute(
            """
            INSERT INTO inspection_records (
                issue_id, inspector_user_id, responsible_authority,
                inspection_status, priority_score_snapshot, priority_factors_json,
                inspection_notes, evidence_url
            )
            VALUES (%s::uuid, %s::uuid, %s, %s, %s, %s::jsonb, %s, %s)
            RETURNING inspection_id::text, inspection_date
            """,
            (
                issue_id,
                user["user_id"],
                payload.responsible_authority,
                payload.inspection_status,
                existing["computed_priority_score"],
                json.dumps({"basis": "transparent_decision_support_heuristic"}),
                payload.inspection_notes,
                payload.evidence_url,
            ),
        )
        insp = cur.fetchone()

        cur.execute(
            """
            UPDATE road_hazards
            SET inspection_status = %s, updated_at = NOW()
            WHERE issue_id = %s::uuid
            """,
            (payload.inspection_status, issue_id),
        )
        cur.execute(
            """
            INSERT INTO verification_history (entity_type, entity_id, previous_status, new_status, changed_by, change_notes)
            VALUES ('road_hazard', %s, %s, %s, %s::uuid, %s)
            """,
            (
                issue_id,
                existing["inspection_status"],
                payload.inspection_status,
                user["user_id"],
                payload.inspection_notes,
            ),
        )
        conn.commit()

    return {
        "issue_id": issue_id,
        "inspection_id": insp["inspection_id"],
        "inspection_status": payload.inspection_status,
    }


class RepairUpdateRequest(BaseModel):
    repair_status: str = Field(
        pattern="^(Repair Status Unknown|Repair Scheduled|Repair Confirmed)$"
    )
    responsible_authority: str | None = None
    confirmation_evidence: str | None = None
    evidence_image_url: str | None = None
    repair_notes: str | None = None


@router.post("/{issue_id}/repair", status_code=status.HTTP_201_CREATED)
def log_repair_update(
    issue_id: str,
    payload: RepairUpdateRequest,
    user: dict = Depends(require_roles("inspector", "authority", "admin")),
) -> dict:
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT repair_status FROM road_hazards WHERE issue_id = %s::uuid",
            (issue_id,),
        )
        existing = cur.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Road hazard issue not found.")

        cur.execute(
            """
            INSERT INTO repair_records (
                issue_id, repair_status, responsible_authority,
                confirmation_evidence, evidence_image_url, repair_notes, updated_by
            )
            VALUES (%s::uuid, %s, %s, %s, %s, %s, %s::uuid)
            RETURNING repair_id::text, last_updated_at
            """,
            (
                issue_id,
                payload.repair_status,
                payload.responsible_authority,
                payload.confirmation_evidence,
                payload.evidence_image_url,
                payload.repair_notes,
                user["user_id"],
            ),
        )
        rep = cur.fetchone()

        cur.execute(
            """
            UPDATE road_hazards
            SET repair_status = %s, updated_at = NOW()
            WHERE issue_id = %s::uuid
            """,
            (payload.repair_status, issue_id),
        )
        cur.execute(
            """
            INSERT INTO verification_history (entity_type, entity_id, previous_status, new_status, changed_by, change_notes)
            VALUES ('road_hazard', %s, %s, %s, %s::uuid, %s)
            """,
            (
                issue_id,
                existing["repair_status"],
                payload.repair_status,
                user["user_id"],
                payload.repair_notes,
            ),
        )
        conn.commit()

    return {
        "issue_id": issue_id,
        "repair_id": rep["repair_id"],
        "repair_status": payload.repair_status,
    }
