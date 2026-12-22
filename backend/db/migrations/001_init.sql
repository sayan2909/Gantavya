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

SET LOCAL search_path TO public, extensions;

CREATE TABLE modes (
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
    ('flight','Flight',true);

CREATE TABLE stops (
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

CREATE INDEX idx_stops_location ON stops USING GIST (location);
CREATE INDEX idx_stops_search_trgm ON stops USING GIN (search_text gin_trgm_ops);
CREATE INDEX idx_stops_status ON stops (status);

CREATE TABLE legs (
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

CREATE INDEX idx_legs_from ON legs (from_stop);
CREATE INDEX idx_legs_to ON legs (to_stop);

CREATE TABLE leg_schedules (
    leg_id UUID PRIMARY KEY REFERENCES legs(id) ON DELETE CASCADE,
    schedule_type TEXT NOT NULL,
    params JSONB NOT NULL DEFAULT '{}'
);

CREATE TABLE fare_observations (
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

CREATE INDEX idx_fareobs_leg ON fare_observations (leg_id, traveled_at DESC);

CREATE TABLE leg_fares (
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

CREATE TABLE transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    from_stop UUID NOT NULL REFERENCES stops(id),
    to_stop UUID NOT NULL REFERENCES stops(id),
    walk_minutes INT NOT NULL,
    step_free BOOLEAN NOT NULL DEFAULT false,
    directions JSONB NOT NULL DEFAULT '[]'
);

CREATE TABLE route_pages (
    slug TEXT PRIMARY KEY,
    from_stop UUID NOT NULL REFERENCES stops(id),
    to_stop UUID NOT NULL REFERENCES stops(id),
    title TEXT NOT NULL,
    title_bn TEXT,
    intro TEXT,
    intro_bn TEXT
);

CREATE TABLE shared_journeys (
    code TEXT PRIMARY KEY,
    journey_snapshot JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ
);

CREATE TABLE trip_feedback (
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

CREATE TABLE reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind TEXT NOT NULL,
    target_type TEXT,
    target_id UUID,
    note TEXT,
    device_id TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE state_rates (
    region_code TEXT NOT NULL,
    mode TEXT NOT NULL REFERENCES modes(code),
    base NUMERIC NOT NULL,
    per_km NUMERIC NOT NULL,
    min_fare NUMERIC NOT NULL,
    source TEXT,
    verified_on DATE,
    PRIMARY KEY (region_code, mode)
);

CREATE TABLE audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor TEXT,
    action TEXT,
    target_type TEXT,
    target_id UUID,
    before JSONB,
    after JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
