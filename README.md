# Gantavya

Transport guide for Kolkata with India-wide baseline estimates.

## Structure

- `backend/`: FastAPI backend (`app/`), SQL migrations (`db/migrations/`), and seed CSVs (`db/seed/`) (Python 3.11, Pydantic v2, psycopg 3, NetworkX)
- `frontend/`: Next.js 14 App Router frontend (TypeScript, Tailwind CSS, next-intl, TanStack Query, MapLibre GL, Serwist PWA)
- `scripts/`: Deployment smoke tests

## Environment variables

Copy `.env.example` to `.env` in `backend/` and `.env.local` in `frontend/` (do not commit `.env` files).

## Running locally

### Database migrations & seed import

```bash
cd backend
python -m app.db.migrate
python -m app.services.imports --kind stops --file db/seed/stops.csv
python -m app.services.imports --kind legs --file db/seed/legs.csv
python -m app.services.imports --kind fares --file db/seed/fares.csv
python -m app.services.imports --kind route_pages --file db/seed/route_pages.csv
```

### Backend

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Run checks:

```bash
cd backend
ruff check .
pytest
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Run checks:

```bash
cd frontend
npm run lint
npm run typecheck
npm run build
```

## Vercel Settings

- **Framework Preset**: Next.js
- **Root Directory**: `frontend`
- **Build Command**: `npm run build`
- **Output Directory**: `.next`
- **Environment Variables**:
  - `NEXT_PUBLIC_API_URL`
  - `NEXT_PUBLIC_MAP_STYLE_URL`
  - `NEXT_PUBLIC_SITE_URL`
  - `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (optional)
  - `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (optional, for Google sign-in)

## Deployment (Section 12)

1. **Database (Supabase)**: Create a Supabase project, enable `postgis` and `pg_trgm`, and copy the Postgres connection string. If using the transaction pooler, keep `prepare_threshold=None` (configured in `backend/app/db/pool.py`). Run `python -m app.db.migrate` and import the seed CSVs.
2. **Backend (Render)**: Create a Render Web Service from `render.yaml` / `backend/Dockerfile` (non-root user, 1 uvicorn worker). Set all backend environment variables, configure health check path `/health`, and set `CORS_ORIGINS` to your Vercel frontend URL.
3. **Frontend (Vercel)**: Import the repository in Vercel with Root Directory `frontend`. Set the `NEXT_PUBLIC_*` environment variables, then redeploy once the final backend URL is known.
4. **Photos**: Create a public Supabase Storage bucket, compress stop photos (~200 KB), and paste their public URLs into `stops.csv`.
5. **Scheduled jobs (GitHub Actions)**: Add repository secrets `API_URL`, `INTERNAL_JOB_TOKEN`, and `DATABASE_URL`. `.github/workflows/nightly.yml` recomputes `leg_fares` / trust scores and stores a 7-day `pg_dump` artifact. Test restoring a dump into a scratch database before demo day.
6. **Uptime**: Configure an uptime monitor on `/health`. Free hosts sleep when idle, so warm up the API before any demo and check the host's terms.
7. **Domain (optional)**: Use a free subdomain or GitHub Student Developer Pack domain.

### Smoke Test

```bash
python scripts/smoke_test.py --api-url https://your-api.onrender.com --web-url https://your-app.vercel.app --route-slug sealdah-to-example-toto-stand
```
