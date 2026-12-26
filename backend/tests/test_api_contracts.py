"""API contract, security, and AI road-damage inference unit tests (run with `pytest`)."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient

from app.main import app
from app.security import create_access_token, hash_password, verify_password

AI_DIR = Path(__file__).resolve().parents[2] / "ai_model"
if str(AI_DIR) not in sys.path:
    sys.path.insert(0, str(AI_DIR))

from road_damage_detector import RoadDamageDetector, SUPPORTED_CLASSES  # noqa: E402
from server import app as ai_app  # noqa: E402

client = TestClient(app)
ai_client = TestClient(ai_app)


def test_health_endpoint_works_without_db():
    resp = client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["service"].startswith("RoadBouncer")
    assert "database" in data


def test_password_hashing_and_verification():
    hashed = hash_password("RoadBouncer#2026")
    assert verify_password("RoadBouncer#2026", hashed) is True
    assert verify_password("wrong-password", hashed) is False


def test_review_endpoint_requires_elevated_role():
    driver_token = create_access_token(
        user_id="00000000-0000-0000-0000-000000000001",
        email="driver@example.in",
        role="driver",
        full_name="Test Driver",
    )
    resp = client.patch(
        "/api/detections/00000000-0000-0000-0000-000000000002/review",
        headers={"Authorization": f"Bearer {driver_token}"},
        json={"review_status": "accepted"},
    )
    assert resp.status_code == 403


def test_upload_rejects_invalid_mime_type():
    resp = client.post(
        "/api/detections/upload",
        files={"file": ("payload.txt", b"not-an-image", "text/plain")},
    )
    assert resp.status_code == 400


def test_temporary_demo_storage_works_without_cloud_keys(monkeypatch, tmp_path):
    import asyncio
    from app.config import Settings, get_settings
    from app.storage import upload_image_bytes

    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("CLOUDINARY_CLOUD_NAME", "")
    get_settings.cache_clear()
    res = asyncio.run(upload_image_bytes(b"\xff\xd8\xff\xe0demo", "image/jpeg", prefix="raw"))
    assert res["provider"] == "temporary_ephemeral_demo"
    assert res["url"].startswith("/demo-uploads/raw/")
    assert "Temporary demo storage" in res["notice"]
    get_settings.cache_clear()


def test_ai_detector_and_service_on_rdd2022_india_image():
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
    assert len(test_imgs) > 0, "Expected downloaded RDD2022 India test images"
    sample_bytes = test_imgs[0].read_bytes()

    detector = RoadDamageDetector()
    result = detector.predict_bytes(sample_bytes)
    assert result["is_ai_prediction"] is True
    assert result["requires_human_verification"] is True
    assert result["model_mode"] == "yolo_custom_weights"
    assert result["weights_origin"] == "fine_tuned_on_rdd2022_india"
    assert set(result["supported_classes"]) == set(SUPPORTED_CLASSES.keys())
    assert result["annotated_image_base64_jpeg"]

    health_resp = ai_client.get("/health")
    assert health_resp.status_code == 200
    assert health_resp.json()["status"] == "ok"

    infer_resp = ai_client.post(
        "/infer",
        files={"file": (test_imgs[0].name, sample_bytes, "image/jpeg")},
    )
    assert infer_resp.status_code == 200
    body = infer_resp.json()
    assert body["is_ai_prediction"] is True
    assert body["image_dimensions"]["width"] > 0
