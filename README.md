# Raasta

Transport guide for Kolkata with India-wide baseline estimates.

## Structure

- `api/`: FastAPI backend (Python 3.11, Pydantic v2)
- `web/`: Next.js 14 App Router frontend (TypeScript, Tailwind CSS)
- `db/`: SQL migrations and seed CSVs

## Environment variables

Copy `.env.example` to `.env` in `api/` and `web/` (do not commit `.env` files).

## Running locally

### API

```bash
cd api
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Verify health endpoint:

```bash
curl http://localhost:8000/health
```

Run checks:

```bash
cd api
ruff check .
pytest
```

### Web

```bash
cd web
npm install
npm run dev
```

Run checks:

```bash
cd web
npm run lint
npm run typecheck
npm run build
```
