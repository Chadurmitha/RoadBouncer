"""RoadBouncer FastAPI Application Entry Point."""

from contextlib import asynccontextmanager
import logging
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app.config import get_settings
from app.db import DatabaseUnavailableError, close_pool, init_pool
from app.routes import ai_detections, auth, hazards, health, india_data, unmet_needs

settings = get_settings()
logging.basicConfig(level=getattr(logging, settings.log_level.upper(), logging.INFO))


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_pool()
    yield
    close_pool()


app = FastAPI(
    title="RoadBouncer API",
    description="India-wide Smart Road Safety & Infrastructure Intelligence Platform",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list() or (["*"] if settings.app_env != "production" else []),
    allow_origin_regex=settings.cors_origin_regex or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(DatabaseUnavailableError)
def db_unavailable_handler(_request: Request, exc: DatabaseUnavailableError):
    return JSONResponse(status_code=503, content={"detail": str(exc)})


Path("uploads").mkdir(parents=True, exist_ok=True)
app.mount("/demo-uploads", StaticFiles(directory="uploads"), name="demo-uploads")
if settings.app_env != "production":
    app.mount("/dev-uploads", StaticFiles(directory="uploads"), name="dev-uploads")

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(india_data.router)
app.include_router(hazards.router)
app.include_router(ai_detections.router)
app.include_router(unmet_needs.router)
