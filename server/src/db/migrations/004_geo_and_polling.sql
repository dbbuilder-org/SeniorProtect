-- Geo areas: maps 3-digit zip prefix to geographic info
CREATE TABLE IF NOT EXISTS geo_areas (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  zip_prefix VARCHAR(3) NOT NULL UNIQUE,
  city VARCHAR(255),
  county VARCHAR(255),
  state_code VARCHAR(2),
  state_name VARCHAR(100),
  latitude NUMERIC(9,6),
  longitude NUMERIC(9,6),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_geo_areas_state ON geo_areas(state_code);

-- Zip poll log: tracks when each prefix was last polled for resources
CREATE TABLE IF NOT EXISTS zip_poll_log (
  zip_prefix VARCHAR(3) PRIMARY KEY,
  last_polled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resource_count INT DEFAULT 0,
  status VARCHAR(20) DEFAULT 'success'
);

-- Enrich local_sites with Places API data
ALTER TABLE local_sites ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE local_sites ADD COLUMN IF NOT EXISTS phone VARCHAR(30);
ALTER TABLE local_sites ADD COLUMN IF NOT EXISTS latitude NUMERIC(9,6);
ALTER TABLE local_sites ADD COLUMN IF NOT EXISTS longitude NUMERIC(9,6);
ALTER TABLE local_sites ADD COLUMN IF NOT EXISTS place_id VARCHAR(255);
ALTER TABLE local_sites ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Unique constraint so re-polls upsert instead of duplicating
CREATE UNIQUE INDEX IF NOT EXISTS idx_local_sites_place ON local_sites(place_id) WHERE place_id IS NOT NULL;
