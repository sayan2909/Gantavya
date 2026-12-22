# Gantavya

Transport guide for Kolkata with India-wide baseline estimates.

## Structure

- `backend/`: Node.js Express API (`src/`) and SQL migrations (`db/migrations/`) (Node.js 20+, Express, Zod, pg)
- `frontend/`: React 18 + Vite + React Router SPA served by a Node.js Express server (`server.js`) (TypeScript, Tailwind CSS, TanStack Query, MapLibre GL)
- `scripts/`: Deployment smoke tests

## Environment variables

Copy `.env.example` to `.env` in `backend/` and `frontend/` (do not commit `.env` files).

## Running locally

### Database migrations & CSV import

```bash
cd backend
npm run migrate
# Import custom CSV data when needed:
# npm run import -- --kind stops --file <path-to-stops.csv>
# npm run import -- --kind legs --file <path-to-legs.csv>
# npm run import -- --kind fares --file <path-to-fares.csv>
# npm run import -- --kind route_pages --file <path-to-route_pages.csv>
```

### Backend

```bash
cd backend
npm install
npm run dev
```

*(Set `DATABASE_URL` in `backend/.env` to connect to your Supabase Postgres database; the server exits on startup if it is not configured.)*

Run checks:

```bash
cd backend
npm run lint
npm test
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

## Deployment Settings (Vite + Node.js)

- **Root Directory**: `frontend`
- **Build Command**: `npm run build`
- **Output Directory**: `dist` (or run `npm start` for the Node.js server)
- **Environment Variables**:
  - `NEXT_PUBLIC_API_URL` (or `VITE_API_URL`)
  - `NEXT_PUBLIC_MAP_STYLE_URL` (or `VITE_MAP_STYLE_URL`)
  - `NEXT_PUBLIC_SITE_URL` (or `VITE_SITE_URL`)
  - `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (optional)
  - `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (optional, for Google sign-in)

## Deployment (Section 12)

1. **Database (Supabase)**: Create a Supabase project, enable `postgis` and `pg_trgm`, and copy the Postgres connection string. Run `npm run migrate` and import the seed CSVs.
2. **Backend (Render)**: Create a Render Web Service from `render.yaml` / `backend/Dockerfile` (Node.js 20, non-root user). Set all backend environment variables, configure health check path `/health`, and set `CORS_ORIGINS` to your Vercel frontend URL.
3. **Frontend (Vercel)**: Import the repository in Vercel with Root Directory `frontend`. Set the `NEXT_PUBLIC_*` environment variables, then redeploy once the final backend URL is known.
4. **Photos**: Create a public Supabase Storage bucket, compress stop photos (~200 KB), and add their public URLs to your stops.
5. **Scheduled jobs (GitHub Actions)**: Add repository secrets `API_URL`, `INTERNAL_JOB_TOKEN`, and `DATABASE_URL`. `.github/workflows/nightly.yml` recomputes `leg_fares` / trust scores and stores a 7-day `pg_dump` artifact. Test restoring a dump into a scratch database before demo day.
6. **Uptime**: Configure an uptime monitor on `/health`. Free hosts sleep when idle, so warm up the API before any demo and check the host's terms.
7. **Domain (optional)**: Use a free subdomain or GitHub Student Developer Pack domain.

### Smoke Test

```bash
node scripts/smoke_test.js --api-url https://your-api.onrender.com --web-url https://your-app.vercel.app --route-slug sealdah-to-example-toto-stand
```
