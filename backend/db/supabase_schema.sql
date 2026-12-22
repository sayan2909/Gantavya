-- Combined Supabase schema script for Gantavya (001 + 002 + 003 + 004).
-- Paste into Supabase Dashboard -> SQL Editor on a fresh project, OR run `npm run migrate` from backend/.

-- === 001_init.sql ===
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
    CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
    CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
    CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
  ELSE
    CREATE EXTENSION IF NOT EXISTS postgis;
    CREATE EXTENSION IF NOT EXISTS pg_trgm;
    CREATE EXTENSION IF NOT EXISTS pgcrypto;
  END IF;
END $$;

SET search_path TO public, extensions;

CREATE TABLE IF NOT EXISTS modes (
    code TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    is_scheduled BOOLEAN NOT NULL DEFAULT false
);

INSERT INTO modes (code, label, is_scheduled) VALUES
    ('walk','Walk',false),('toto','Toto',false),('e_rickshaw','E-rickshaw',false),
    ('shared_auto','Shared auto',false),('auto','Auto',false),
    ('yellow_taxi','Yellow taxi',false),
    ('prepaid_taxi','Prepaid taxi',false),('app_cab','App cab',false),
    ('bike_taxi','Bike taxi',false),
    ('city_bus','City bus',false),('metro','Metro',true),('local_train','Local train',true),
    ('train','Train',true),('tram','Tram',true),('ferry','Ferry',false),
    ('flight','Flight',true)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS stops (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    name_bn TEXT,
    aliases TEXT[] NOT NULL DEFAULT '{}',
    search_text TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL,
    location GEOGRAPHY(Point, 4326) NOT NULL,
    landmark_hint TEXT,
    landmark_hint_bn TEXT,
    photo_urls TEXT[] NOT NULL DEFAULT '{}',
    parent_stop_id UUID REFERENCES stops(id),
    region_code TEXT NOT NULL DEFAULT 'WB',
    zone TEXT NOT NULL DEFAULT 'kolkata',
    source TEXT NOT NULL DEFAULT 'admin',
    status TEXT NOT NULL DEFAULT 'verified',
    last_verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stops_location ON stops USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_stops_search_trgm ON stops USING GIN (search_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_stops_status ON stops (status);

CREATE TABLE IF NOT EXISTS legs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    from_stop UUID NOT NULL REFERENCES stops(id),
    to_stop UUID NOT NULL REFERENCES stops(id),
    mode TEXT NOT NULL REFERENCES modes(code),
    operator TEXT,
    vehicle_type TEXT,
    fare_basis TEXT NOT NULL DEFAULT 'per_person',
    fare_type TEXT NOT NULL DEFAULT 'negotiated',
    official_fare NUMERIC,
    seed_fare_low NUMERIC,
    seed_fare_high NUMERIC,
    typical_minutes INT NOT NULL,
    distance_km NUMERIC,
    reliability NUMERIC NOT NULL DEFAULT 0.8 CHECK (reliability BETWEEN 0 AND 1),
    directions JSONB NOT NULL DEFAULT '[]',
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'verified',
    source TEXT NOT NULL DEFAULT 'admin',
    last_verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (from_stop <> to_stop)
);

CREATE INDEX IF NOT EXISTS idx_legs_from ON legs (from_stop);
CREATE INDEX IF NOT EXISTS idx_legs_to ON legs (to_stop);

CREATE TABLE IF NOT EXISTS leg_schedules (
    leg_id UUID PRIMARY KEY REFERENCES legs(id) ON DELETE CASCADE,
    schedule_type TEXT NOT NULL,
    params JSONB NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS fare_observations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    leg_id UUID NOT NULL REFERENCES legs(id) ON DELETE CASCADE,
    amount NUMERIC NOT NULL CHECK (amount > 0),
    fare_basis TEXT NOT NULL,
    vehicle_type TEXT,
    time_band TEXT,
    traveled_at TIMESTAMPTZ NOT NULL,
    source TEXT NOT NULL DEFAULT 'community',
    device_id TEXT,
    weight NUMERIC NOT NULL DEFAULT 1.0,
    status TEXT NOT NULL DEFAULT 'accepted',
    context JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fareobs_leg ON fare_observations (leg_id, traveled_at DESC);

CREATE TABLE IF NOT EXISTS leg_fares (
    leg_id UUID PRIMARY KEY REFERENCES legs(id) ON DELETE CASCADE,
    median NUMERIC,
    low NUMERIC,
    high NUMERIC,
    n_reports INT NOT NULL DEFAULT 0,
    n_distinct_reporters INT NOT NULL DEFAULT 0,
    confidence TEXT NOT NULL DEFAULT 'unverified',
    possible_change BOOLEAN NOT NULL DEFAULT false,
    median_wait_min NUMERIC,
    computed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    from_stop UUID NOT NULL REFERENCES stops(id),
    to_stop UUID NOT NULL REFERENCES stops(id),
    walk_minutes INT NOT NULL,
    step_free BOOLEAN NOT NULL DEFAULT false,
    directions JSONB NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS route_pages (
    slug TEXT PRIMARY KEY,
    from_stop UUID NOT NULL REFERENCES stops(id),
    to_stop UUID NOT NULL REFERENCES stops(id),
    title TEXT NOT NULL,
    title_bn TEXT,
    intro TEXT,
    intro_bn TEXT
);

CREATE TABLE IF NOT EXISTS shared_journeys (
    code TEXT PRIMARY KEY,
    journey_snapshot JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS trip_feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    search_id TEXT,
    journey_snapshot JSONB NOT NULL,
    actual_minutes INT,
    actual_cost NUMERIC,
    delay_minutes INT,
    rating INT CHECK (rating BETWEEN 1 AND 5),
    notes TEXT,
    device_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind TEXT NOT NULL,
    target_type TEXT,
    target_id UUID,
    note TEXT,
    device_id TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS state_rates (
    region_code TEXT NOT NULL,
    mode TEXT NOT NULL REFERENCES modes(code),
    base NUMERIC NOT NULL,
    per_km NUMERIC NOT NULL,
    min_fare NUMERIC NOT NULL,
    source TEXT,
    verified_on DATE,
    PRIMARY KEY (region_code, mode)
);

CREATE TABLE IF NOT EXISTS audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor TEXT,
    action TEXT,
    target_type TEXT,
    target_id UUID,
    before JSONB,
    after JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- === 002_seed_modes_rates.sql ===
INSERT INTO state_rates (region_code, mode, base, per_km, min_fare, source, verified_on) VALUES
    ('IN', 'auto', 25, 12, 30, 'unverified', NULL),
    ('IN', 'bike_taxi', 15, 7, 20, 'unverified', NULL),
    ('IN', 'yellow_taxi', 30, 16, 40, 'unverified', NULL),
    ('IN', 'app_cab', 40, 15, 60, 'unverified', NULL),
    ('WB', 'auto', 15, 10, 15, 'unverified', NULL),
    ('WB', 'bike_taxi', 15, 7, 20, 'unverified', NULL),
    ('WB', 'yellow_taxi', 30, 15, 30, 'unverified', NULL),
    ('WB', 'app_cab', 45, 16, 70, 'unverified', NULL)
ON CONFLICT (region_code, mode) DO NOTHING;

-- === 003_accounts.sql ===
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    google_sub TEXT UNIQUE,
    email TEXT UNIQUE NOT NULL,
    display_name TEXT,
    language TEXT NOT NULL DEFAULT 'en',
    role TEXT NOT NULL DEFAULT 'user',
    trust_score NUMERIC NOT NULL DEFAULT 1.0,
    banned BOOLEAN NOT NULL DEFAULT false,
    consent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS saved_trips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    journey JSONB NOT NULL,
    snapshot_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, snapshot_hash)
);

ALTER TABLE stops ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE legs ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE fare_observations ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE trip_feedback ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS email_otps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    consumed_at TIMESTAMPTZ,
    ip TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_otps_email ON email_otps (email, created_at DESC);

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- === 004_supabase_rls.sql ===
ALTER TABLE modes ENABLE ROW LEVEL SECURITY;
ALTER TABLE stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE legs ENABLE ROW LEVEL SECURITY;
ALTER TABLE leg_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE fare_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE leg_fares ENABLE ROW LEVEL SECURITY;
ALTER TABLE transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE route_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE shared_journeys ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE state_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved_trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_otps ENABLE ROW LEVEL SECURITY;
ALTER TABLE refresh_tokens ENABLE ROW LEVEL SECURITY;

-- === Track applied migrations so `npm run migrate` stays in sync ===
CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO schema_migrations (version) VALUES
    ('001_init.sql'),
    ('002_seed_modes_rates.sql'),
    ('003_accounts.sql'),
    ('004_supabase_rls.sql')
ON CONFLICT (version) DO NOTHING;
