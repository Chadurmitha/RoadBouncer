# RoadBouncer – FastAPI Backend (`backend/`)

## Production Start Command (Render)
```bash
uvicorn app.main:app --host 0.0.0.0 --port $PORT
```

## Required Environment Variables (See `../.env.example`)
- `DATABASE_URL` — PostgreSQL + PostGIS SSL connection string (Neon or Supabase)
- `JWT_SECRET_KEY` — Strong random secret for JWT signing
- `CORS_ORIGINS` — Comma-separated allowed origins (e.g., `https://roadbouncer.vercel.app`)
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` (or `CLOUDINARY_*`)
- `AI_SERVICE_URL` — Hosted YOLO inference endpoint (e.g., Hugging Face Spaces)

## Local Development
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
