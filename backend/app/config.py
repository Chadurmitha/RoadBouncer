"""Environment-driven settings for RoadBouncer FastAPI Backend."""

from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(ROOT_ENV_FILE), ".env"),
        extra="ignore",
    )

    app_env: str = "development"
    app_name: str = "RoadBouncer API"
    log_level: str = "INFO"

    database_url: str = ""
    cors_origins: str = ""
    cors_origin_regex: str = ""

    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60

    supabase_url: str = ""
    supabase_service_role_key: str = ""
    supabase_storage_bucket: str = "roadbouncer-images"

    cloudinary_cloud_name: str = ""
    cloudinary_api_key: str = ""
    cloudinary_api_secret: str = ""

    ai_service_url: str = ""
    ai_model_path: str = "../ai_model/weights/roadbouncer_yolo.pt"
    ai_confidence_threshold: float = 0.25
    max_upload_image_mb: int = 10

    def cors_origin_list(self) -> list[str]:
        origins = [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]
        if self.app_env != "production":
            expanded = list(origins)
            for orig in origins:
                if "localhost" in orig:
                    alias = orig.replace("localhost", "127.0.0.1")
                    if alias not in expanded:
                        expanded.append(alias)
                elif "127.0.0.1" in orig:
                    alias = orig.replace("127.0.0.1", "localhost")
                    if alias not in expanded:
                        expanded.append(alias)
            return expanded
        return origins


@lru_cache
def get_settings() -> Settings:
    return Settings()
