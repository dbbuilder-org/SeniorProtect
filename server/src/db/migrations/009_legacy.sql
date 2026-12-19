-- Migration 009: Legacy feature — questions, sessions, responses, share tokens

CREATE TABLE IF NOT EXISTS legacy_questions (
  id                  SERIAL PRIMARY KEY,
  category            VARCHAR(50) NOT NULL,
  question_text       TEXT NOT NULL,
  audio_asset_path    TEXT,
  voice_only          BOOLEAN NOT NULL DEFAULT FALSE,
  follow_up_hints     TEXT[] NOT NULL DEFAULT '{}',
  emotional_weight    SMALLINT NOT NULL DEFAULT 1 CHECK (emotional_weight BETWEEN 1 AND 3),
  estimated_minutes   SMALLINT NOT NULL DEFAULT 3,
  tags                TEXT[] NOT NULL DEFAULT '{}',
  served_after_count  SMALLINT NOT NULL DEFAULT 0,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  display_order       INT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS legacy_sessions (
  id                   SERIAL PRIMARY KEY,
  user_id              VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  questions_answered   INT NOT NULL DEFAULT 0,
  personality_profile  JSONB,
  profile_generated_at TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id)
);

CREATE TABLE IF NOT EXISTS legacy_responses (
  id                        SERIAL PRIMARY KEY,
  user_id                   VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id               INT NOT NULL REFERENCES legacy_questions(id),
  response_text             TEXT,
  audio_path                TEXT,
  audio_duration_seconds    INT,
  transcription_confidence  FLOAT,
  ai_summary                TEXT,
  key_quotes                TEXT[] DEFAULT '{}',
  emotional_tone            VARCHAR(50),
  personality_tags          JSONB DEFAULT '[]',
  is_private                BOOLEAN NOT NULL DEFAULT FALSE,
  responded_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, question_id)
);

CREATE TABLE IF NOT EXISTS legacy_share_tokens (
  id          SERIAL PRIMARY KEY,
  user_id     VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token       VARCHAR(64) NOT NULL UNIQUE,
  label       VARCHAR(100),
  notify_email VARCHAR(255),
  expires_at  TIMESTAMPTZ,
  view_count  INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_legacy_questions_order ON legacy_questions(display_order) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_legacy_responses_user ON legacy_responses(user_id, responded_at DESC);
CREATE INDEX IF NOT EXISTS idx_legacy_sessions_user ON legacy_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_legacy_share_tokens_token ON legacy_share_tokens(token);
CREATE INDEX IF NOT EXISTS idx_legacy_share_tokens_user ON legacy_share_tokens(user_id);
