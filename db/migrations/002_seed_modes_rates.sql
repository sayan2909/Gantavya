-- Placeholder state_rates rows; replace with verified published tariffs and dates.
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
