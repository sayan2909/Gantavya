# Supabase Database Setup for Gantavya

Your `backend/` folder is now ready to connect directly to **Supabase Postgres** (with automatic TLS/SSL detection, PostGIS/trigram extensions, Row Level Security enabled for PostgREST protection, a one-click SQL Editor script, and a single seed command).

## 1. Create Your Supabase Project
1. Go to [supabase.com](https://supabase.com) and create a new project.
2. Open **Project Settings → Connect → Connection string → Transaction pooler** (port `6543`).
3. Copy the URI and replace `[YOUR-PASSWORD]` with your database password (URL-encode special characters like `@`, `#`, `:`).

## 2. Configure `backend/.env`
Set `DATABASE_URL` in `backend/.env`:

```env
DATABASE_URL=postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:6543/postgres
```

`backend/src/db/pool.js` automatically enables SSL (`ssl: { rejectUnauthorized: false }`) for `*.supabase.co` and `*.pooler.supabase.com` hosts while leaving local Postgres non-SSL.

## 3. Create Tables

### Option A — CLI command (Recommended)
From `backend/`:

```bash
npm run migrate
```

This applies `001_init.sql`, `002_seed_modes_rates.sql`, `003_accounts.sql`, and `004_supabase_rls.sql`.

*(You can import additional CSVs anytime using `npm run import -- --kind <stops|legs|fares|route_pages> --file <path>` or via the Admin page.)*

### Option B — Supabase Dashboard SQL Editor
1. Open **SQL Editor → New query** in your Supabase project.
2. Paste the contents of [`db/supabase_schema.sql`](db/supabase_schema.sql) and click **Run**.

## 4. Optional: Stop Photos Bucket
1. Open **Storage → New bucket** and create a **public** bucket named `stop-photos`.
2. Upload compressed stop photos and add their public URLs to your stops in Supabase Table Editor or via CSV import.

## 5. Verify
1. In **Table Editor**, confirm tables (`modes`, `stops`, `legs`, `fare_observations`, `users`, etc.) exist and show **RLS enabled**.
2. Start the API:
   ```bash
   npm run dev
   ```
3. Check `http://localhost:8000/health` and `http://localhost:8000/api/v1/coverage`.
