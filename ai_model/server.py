"""
RoadBouncer – Standalone AI Inference Microservice

Designed for CPU deployment on Hugging Face Spaces (16 GB RAM CPU Basic) or
separate container hosting so PyTorch/YOLO does not exceed Render's 512 MB limit.
"""

import os
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from road_damage_detector import RoadDamageDetector

MAX_IMAGE_BYTES = int(os.getenv("MAX_UPLOAD_IMAGE_MB", "10")) * 1024 * 1024
ALLOWED_MIME = {"image/jpeg", "image/png", "image/webp"}

app = FastAPI(title="RoadBouncer AI Inference Service", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

detector = RoadDamageDetector(
    weights_path=os.getenv("AI_MODEL_PATH", "weights/roadbouncer_yolo.pt"),
    conf_threshold=float(os.getenv("AI_CONFIDENCE_THRESHOLD", "0.25")),
)


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "service": "roadbouncer-ai-inference",
        "model_mode": detector.model_mode,
        "weights_origin": detector.weights_origin,
        "base_model": detector.base_model,
        "weights_path": detector.weights_path,
        "eval_summary": detector.eval_summary,
    }


@app.post("/infer")
async def infer(file: UploadFile = File(...)) -> dict:
    if file.content_type not in ALLOWED_MIME:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported image MIME type '{file.content_type}'. Allowed: JPEG, PNG, WebP.",
        )
    content = await file.read()
    if not content or len(content) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=400,
            detail=f"Image must be between 1 byte and {MAX_IMAGE_BYTES // (1024 * 1024)} MB.",
        )
    try:
        return detector.predict_bytes(content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
