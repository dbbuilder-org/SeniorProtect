-- Migration 010: Notification preferences and delivery log

-- Per-user notification preferences
-- { email: bool, push: bool, sms: bool, phone: string|null, reminderHour: int (0-23) }
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS notification_preferences JSONB NOT NULL
    DEFAULT '{"email":true,"push":true,"sms":false,"phone":null,"reminderHour":9}'::jsonb;

-- Delivery log — prevents double-sends and enables auditing
CREATE TABLE IF NOT EXISTS notification_log (
  id          BIGSERIAL PRIMARY KEY,
  user_id     VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel     VARCHAR(20) NOT NULL CHECK (channel IN ('push','email','sms')),
  type        VARCHAR(50) NOT NULL,
  sent_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notification_log_user_type
  ON notification_log(user_id, type, sent_at DESC);
