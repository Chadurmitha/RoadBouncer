"""Persistent cloud object storage adapter (Supabase Storage / Cloudinary)."""

from __future__ import annotations

import hashlib
import time
import uuid
from pathlib import Path

import httpx
from fastapi import HTTPException

from app.config import get_settings

ALLOWED_MIME_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


async def upload_image_bytes(
    data: bytes,
    mime_type: str,
    prefix: str = "raw",
) -> dict[str, str]:
    settings = get_settings()
    ext = ALLOWED_MIME_TYPES.get(mime_type)
    if not ext:
        raise HTTPException(status_code=400, detail="Unsupported image MIME type.")

    max_bytes = settings.max_upload_image_mb * 1024 * 1024
    if not data or len(data) > max_bytes:
        raise HTTPException(
            status_code=400,
            detail=f"Image size must be between 1 byte and {settings.max_upload_image_mb} MB.",
        )

    sha256 = hashlib.sha256(data).hexdigest()
    object_name = f"{prefix}/{uuid.uuid4().hex}{ext}"

    # 1. Supabase Storage (preferred SQL-paired bucket)
    if settings.supabase_url and settings.supabase_service_role_key:
        endpoint = (
            f"{settings.supabase_url.rstrip('/')}/storage/v1/object/"
            f"{settings.supabase_storage_bucket}/{object_name}"
        )
        headers = {
            "Authorization": f"Bearer {settings.supabase_service_role_key}",
            "apikey": settings.supabase_service_role_key,
            "Content-Type": mime_type,
        }
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(endpoint, content=data, headers=headers)
            if resp.status_code not in (200, 201):
                raise HTTPException(
                    status_code=502,
                    detail=f"Supabase Storage upload failed ({resp.status_code}).",
                )
        public_url = (
            f"{settings.supabase_url.rstrip('/')}/storage/v1/object/public/"
            f"{settings.supabase_storage_bucket}/{object_name}"
        )
        return {"url": public_url, "sha256": sha256, "provider": "supabase_storage"}

    # 2. Cloudinary signed upload
    if (
        settings.cloudinary_cloud_name
        and settings.cloudinary_api_key
        and settings.cloudinary_api_secret
    ):
        timestamp = str(int(time.time()))
        folder = f"roadbouncer/{prefix}"
        to_sign = f"folder={folder}&timestamp={timestamp}{settings.cloudinary_api_secret}"
        signature = hashlib.sha1(to_sign.encode("utf-8")).hexdigest()
        endpoint = (
            f"https://api.cloudinary.com/v1_1/{settings.cloudinary_cloud_name}/image/upload"
        )
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                endpoint,
                data={
                    "api_key": settings.cloudinary_api_key,
                    "timestamp": timestamp,
                    "folder": folder,
                    "signature": signature,
                },
                files={"file": (object_name, data, mime_type)},
            )
            if resp.status_code != 200:
                raise HTTPException(
                    status_code=502,
                    detail=f"Cloudinary upload failed ({resp.status_code}).",
                )
            payload = resp.json()
        return {"url": payload["secure_url"], "sha256": sha256, "provider": "cloudinary"}

    # 3. Local dev storage ONLY when APP_ENV != production
    if settings.app_env != "production":
        dev_dir = Path("uploads") / prefix
        dev_dir.mkdir(parents=True, exist_ok=True)
        filename = f"{uuid.uuid4().hex}{ext}"
        (dev_dir / filename).write_bytes(data)
        return {"url": f"/dev-uploads/{prefix}/{filename}", "sha256": sha256, "provider": "local_dev_only"}

    raise HTTPException(
        status_code=503,
        detail=(
            "Persistent image storage is not configured. Set SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY "
            "or CLOUDINARY_* environment variables in production."
        ),
    )
