-- Migration 011: Behavior profile cache on legacy_sessions
-- Stores AI-extracted behavioral fingerprints used for impersonation detection.
-- Populated lazily after personality profile generation; consumed on every threat check.

ALTER TABLE legacy_sessions
  ADD COLUMN IF NOT EXISTS behavior_profile JSONB;

-- Index for fast lookup during checks
CREATE INDEX IF NOT EXISTS idx_legacy_sessions_behavior
  ON legacy_sessions(user_id)
  WHERE behavior_profile IS NOT NULL;
