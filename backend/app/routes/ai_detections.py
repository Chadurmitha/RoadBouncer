"""Road Image Upload, AI Detection Submission & Reviewer Verification Endpoints."""

from __future__ import annotations

import asyncio
import base64
import json
import sys
from pathlib import Path
from typing import Any

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field

from app.config import get_settings
from app.db import get_db_conn
from app.security import get_optional_user, require_roles
from app.storage import ALLOWED_MIME_TYPES, upload_image_bytes

router = APIRouter(prefix="/api/detections", tags=["ai-detections"])

SUPPORTED_CLASSES = {
    "pothole",
    "longitudinal_crack",
    "transverse_crack",
    "crocodile_crack",
    "damaged_road_section",
    "waterlogging",
    "obstruction",
}


async def _run_ai_inference(image_bytes: bytes, filename: str, mime_type: str) -> dict[str, Any]:
    settings = get_settings()
    if settings.ai_service_url:
        infer_url = settings.ai_service_url.strip().rstrip("/")
        if not infer_url.endswith("/infer"):
            infer_url = f"{infer_url}/infer"
        last_exc: Exception | None = None
        async with httpx.AsyncClient(timeout=90.0) as client:
            for attempt in range(2):
                try:
                    resp = await client.post(
                        infer_url,
                        files={"file": (filename or "road.jpg", image_bytes, mime_type)},
                    )
                except httpx.HTTPError as exc:
                    last_exc = exc
                    if attempt == 0:
                        await asyncio.sleep(2.5)
                        continue
                    raise HTTPException(
                        status_code=503,
                        detail=f"Remote AI inference service unavailable: {exc}",
                    ) from exc

                if resp.status_code == 503 and attempt == 0:
                    await asyncio.sleep(2.5)
                    continue
                if resp.status_code != 200:
                    raise HTTPException(
                        status_code=502,
                        detail=f"AI inference service returned HTTP {resp.status_code}.",
                    )
                return resp.json()

        raise HTTPException(
            status_code=503,
            detail=f"Remote AI inference service unavailable: {last_exc}",
        )

    # Optional in-process fallback ONLY when ai_model exists locally (e.g., dev machine)
    ai_dir = Path(__file__).resolve().parents[3] / "ai_model"
    if ai_dir.exists():
        if str(ai_dir) not in sys.path:
            sys.path.insert(0, str(ai_dir))
        try:
            from road_damage_detector import RoadDamageDetector

            detector = RoadDamageDetector(
                weights_path=settings.ai_model_path,
                conf_threshold=settings.ai_confidence_threshold,
            )
            return detector.predict_bytes(image_bytes)
        except ImportError:
            pass

    raise HTTPException(
        status_code=503,
        detail="AI inference service is not configured. Set AI_SERVICE_URL in environment variables.",
    )


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_and_detect(
    file: UploadFile = File(...),
    state_code: str | None = Form(default=None),
    state_name: str | None = Form(default=None),
    district_name: str | None = Form(default=None),
    city_name: str | None = Form(default=None),
    road_name_input: str | None = Form(default=None),
    device_latitude: float | None = Form(default=None, ge=6.0, le=37.5),
    device_longitude: float | None = Form(default=None, ge=68.0, le=97.5),
    location_source: str = Form(default="none"),
    current_user: dict | None = Depends(get_optional_user),
) -> dict:
    if file.content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Unsupported image format. Upload JPEG, PNG, or WebP.",
        )
    if location_source not in {"none", "device_gps", "verified_road_reference"}:
        raise HTTPException(status_code=400, detail="Invalid location_source.")
    if (device_latitude is None) != (device_longitude is None):
        raise HTTPException(
            status_code=400,
            detail="Both device_latitude and device_longitude must be provided together.",
        )
    if device_latitude is None and location_source != "none":
        location_source = "none"

    image_bytes = await file.read()
    raw_stored = await upload_image_bytes(image_bytes, file.content_type, prefix="raw")
    ai_result = await _run_ai_inference(image_bytes, file.filename or "road.jpg", file.content_type)

    annotated_url = None
    if ai_result.get("annotated_image_base64_jpeg"):
        ann_bytes = base64.b64decode(ai_result["annotated_image_base64_jpeg"])
        ann_stored = await upload_image_bytes(ann_bytes, "image/jpeg", prefix="annotated")
        annotated_url = ann_stored["url"]

    user_id = current_user["user_id"] if current_user else None
    detections_list = ai_result.get("detections", [])

    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO ai_detection_results (
                uploaded_by, image_storage_url, annotated_image_url, image_sha256,
                image_mime_type, image_size_bytes, model_name, model_version,
                detections_json, primary_damage_class, max_confidence,
                device_latitude, device_longitude, location_source,
                state_code, state_name, district_name, city_name, road_name_input,
                captured_at, review_status
            )
            VALUES (
                %s::uuid, %s, %s, %s,
                %s, %s, %s, %s,
                %s::jsonb, %s, %s,
                %s, %s, %s,
                %s, %s, %s, %s, %s,
                NOW(), 'pending_review'
            )
            RETURNING detection_id::text, review_status, created_at
            """,
            (
                user_id,
                raw_stored["url"],
                annotated_url,
                raw_stored["sha256"],
                file.content_type,
                len(image_bytes),
                ai_result.get("model_name", "RoadBouncer-YOLO"),
                ai_result.get("model_version", "1.0.0"),
                json.dumps(detections_list),
                ai_result.get("primary_damage_class"),
                ai_result.get("max_confidence"),
                device_latitude,
                device_longitude,
                location_source,
                state_code,
                state_name,
                district_name,
                city_name,
                road_name_input,
            ),
        )
        saved = cur.fetchone()
        conn.commit()

    return {
        "detection_id": saved["detection_id"],
        "review_status": saved["review_status"],
        "is_ai_prediction": True,
        "requires_human_verification": True,
        "image_url": raw_stored["url"],
        "annotated_image_url": annotated_url,
        "storage_provider": raw_stored["provider"],
        "storage_notice": raw_stored.get("notice"),
        "model_name": ai_result.get("model_name"),
        "model_mode": ai_result.get("model_mode"),
        "weights_origin": ai_result.get("weights_origin"),
        "base_model": ai_result.get("base_model"),
        "eval_summary": ai_result.get("eval_summary"),
        "primary_damage_class": ai_result.get("primary_damage_class"),
        "max_confidence": ai_result.get("max_confidence"),
        "detections": detections_list,
        "road_name_input": road_name_input,
        "device_latitude": device_latitude,
        "device_longitude": device_longitude,
        "location_source": location_source,
        "state_code": state_code,
        "state_name": state_name,
        "city_name": city_name,
    }


@router.get("")
def list_detections(
    review_status: str | None = None,
    state_code: str | None = None,
) -> dict:
    clauses = []
    params: list = []
    if review_status:
        clauses.append("review_status = %s")
        params.append(review_status)
    if state_code:
        clauses.append("state_code = %s")
        params.append(state_code)
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT detection_id::text, image_storage_url, annotated_image_url,
                   model_name, model_version, detections_json, primary_damage_class,
                   max_confidence, device_latitude, device_longitude, location_source,
                   state_code, state_name, district_name, city_name, road_name_input,
                   review_status, corrected_damage_class, review_notes,
                   linked_issue_id::text, created_at
            FROM ai_detection_results
            {where_sql}
            ORDER BY created_at DESC
            LIMIT 100
            """,
            params,
        )
        rows = cur.fetchall()
    return {"count": len(rows), "detections": rows}


class ReviewDetectionRequest(BaseModel):
    review_status: str = Field(pattern="^(accepted|rejected|needs_verification)$")
    corrected_damage_class: str | None = None
    review_notes: str | None = None
    promote_to_hazard: bool = False
    verified_road_name: str | None = None
    verified_latitude: float | None = Field(default=None, ge=6.0, le=37.5)
    verified_longitude: float | None = Field(default=None, ge=68.0, le=97.5)
    severity: str = Field(default="moderate", pattern="^(low|moderate|high|critical|unknown)$")
    state_code: str | None = None
    state_name: str | None = None
    district_name: str | None = None
    city_name: str | None = None


@router.patch("/{detection_id}/review")
def review_detection(
    detection_id: str,
    payload: ReviewDetectionRequest,
    reviewer: dict = Depends(require_roles("inspector", "authority", "admin")),
) -> dict:
    if payload.corrected_damage_class and payload.corrected_damage_class not in SUPPORTED_CLASSES:
        raise HTTPException(status_code=400, detail="Unsupported corrected_damage_class.")

    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT * FROM ai_detection_results WHERE detection_id = %s::uuid",
            (detection_id,),
        )
        det = cur.fetchone()
        if not det:
            raise HTTPException(status_code=404, detail="AI detection record not found.")

        linked_issue_id = det["linked_issue_id"]
        if payload.promote_to_hazard:
            if payload.review_status != "accepted":
                raise HTTPException(
                    status_code=400,
                    detail="Only accepted AI detections can be promoted to verified hazards.",
                )
            lat = payload.verified_latitude if payload.verified_latitude is not None else det["device_latitude"]
            lon = payload.verified_longitude if payload.verified_longitude is not None else det["device_longitude"]
            if lat is None or lon is None:
                raise HTTPException(
                    status_code=400,
                    detail="Verified latitude and longitude are required before publishing a road hazard.",
                )
            damage_cls = (
                payload.corrected_damage_class
                or det["primary_damage_class"]
                or "damaged_road_section"
            )
            road_name = payload.verified_road_name or det["road_name_input"] or "Verified Road Segment"
            cur.execute(
                """
                INSERT INTO road_hazards (
                    road_name, city_name, district_name, state_code, state_name,
                    latitude, longitude, damage_type, severity,
                    source_type, verification_status, inspection_status, repair_status,
                    verification_notes, created_by
                )
                VALUES (
                    %s, %s, %s, %s, %s,
                    %s, %s, %s, %s,
                    'ai_reviewed', 'verified', 'Needs Inspection', 'Repair Status Unknown',
                    %s, %s::uuid
                )
                RETURNING issue_id
                """,
                (
                    road_name,
                    payload.city_name or det["city_name"],
                    payload.district_name or det["district_name"],
                    payload.state_code or det["state_code"],
                    payload.state_name or det["state_name"],
                    lat,
                    lon,
                    damage_cls,
                    payload.severity,
                    payload.review_notes,
                    reviewer["user_id"],
                ),
            )
            linked_issue_id = cur.fetchone()["issue_id"]

        cur.execute(
            """
            UPDATE ai_detection_results
            SET review_status = %s,
                corrected_damage_class = %s,
                review_notes = %s,
                reviewed_by = %s::uuid,
                reviewed_at = NOW(),
                linked_issue_id = %s
            WHERE detection_id = %s::uuid
            """,
            (
                payload.review_status,
                payload.corrected_damage_class,
                payload.review_notes,
                reviewer["user_id"],
                linked_issue_id,
                detection_id,
            ),
        )
        cur.execute(
            """
            INSERT INTO verification_history (entity_type, entity_id, previous_status, new_status, changed_by, change_notes)
            VALUES ('ai_detection', %s, %s, %s, %s::uuid, %s)
            """,
            (
                detection_id,
                det["review_status"],
                payload.review_status,
                reviewer["user_id"],
                payload.review_notes,
            ),
        )
        conn.commit()

    return {
        "detection_id": detection_id,
        "review_status": payload.review_status,
        "linked_issue_id": str(linked_issue_id) if linked_issue_id else None,
    }
