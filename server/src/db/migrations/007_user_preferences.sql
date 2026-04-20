-- Migration 007: User preferences columns
-- Changes font_size_preference from VARCHAR to INTEGER (0=XS, 1=S, 2=M, 3=L, 4=XL)
-- Adds voice_settings JSONB and push_token TEXT

-- Drop the VARCHAR default before changing type
ALTER TABLE users
  ALTER COLUMN font_size_preference DROP DEFAULT;

-- Convert font_size_preference from VARCHAR to INTEGER
ALTER TABLE users
  ALTER COLUMN font_size_preference TYPE INTEGER
    USING CASE font_size_preference
      WHEN 'small'  THEN 0
      WHEN 'medium' THEN 1
      WHEN 'large'  THEN 2
      WHEN 'xlarge' THEN 3
      ELSE 2
    END;

-- Set integer default (2 = medium/default) and NOT NULL
ALTER TABLE users
  ALTER COLUMN font_size_preference SET DEFAULT 2,
  ALTER COLUMN font_size_preference SET NOT NULL;

-- Add constraint: 0–4 maps to XS/S/M/L/XL
ALTER TABLE users
  ADD CONSTRAINT users_font_size_preference_check
    CHECK (font_size_preference >= 0 AND font_size_preference <= 4);

-- Add new columns for future features
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS voice_settings JSONB,
  ADD COLUMN IF NOT EXISTS push_token TEXT;
