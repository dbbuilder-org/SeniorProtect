-- Add zip code to users
ALTER TABLE users ADD COLUMN IF NOT EXISTS zip_code VARCHAR(10);

-- Local sites table (keyed on 3-digit zip prefix)
CREATE TABLE IF NOT EXISTS local_sites (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(255) NOT NULL,
  domain VARCHAR(255) NOT NULL,
  category VARCHAR(50) NOT NULL,
  description TEXT,
  zip_prefix VARCHAR(3) NOT NULL,
  verified BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_local_sites_zip ON local_sites(zip_prefix);
CREATE INDEX IF NOT EXISTS idx_local_sites_domain ON local_sites(domain);
