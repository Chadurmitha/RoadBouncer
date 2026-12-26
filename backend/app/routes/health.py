"""Health & Readiness Endpoint."""

from fastapi import APIRouter

from app.config import get_settings
from app.db import check_db_health

router = APIRouter(tags=["health"])


@router.get("/health")
def health_check() -> dict:
    settings = get_settings()
    db_status = check_db_health()
    storage_configured = bool(
        (settings.supabase_url and settings.supabase_service_role_key)
        or (settings.cloudinary_cloud_name and settings.cloudinary_api_key and settings.cloudinary_api_secret)
    )
    return {
        "status": "ok" if db_status["connected"] else "degraded",
        "service": settings.app_name,
        "environment": settings.app_env,
        "database": db_status,
        "storage_configured": storage_configured,
        "ai_service_configured": bool(settings.ai_service_url),
    }
