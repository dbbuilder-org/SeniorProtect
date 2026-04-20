-- Migration 008: Subscription infrastructure
-- Adds subscription tier, RevenueCat/Stripe fields, and gift codes table

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS subscription_tier VARCHAR(20) NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS revenuecat_user_id VARCHAR(255),
  ADD COLUMN IF NOT EXISTS stripe_customer_id VARCHAR(255);

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_subscription_tier_check;

ALTER TABLE users
  ADD CONSTRAINT users_subscription_tier_check
    CHECK (subscription_tier IN ('free', 'premium'));

CREATE TABLE IF NOT EXISTS gift_codes (
  id                        SERIAL PRIMARY KEY,
  code                      VARCHAR(32) NOT NULL UNIQUE,
  duration_months           INT NOT NULL DEFAULT 12,
  purchased_by_email        VARCHAR(255),
  redeemed_by_user_id       VARCHAR(255) REFERENCES users(id) ON DELETE SET NULL,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  redeemed_at               TIMESTAMPTZ,
  stripe_payment_intent_id  VARCHAR(255)
);

CREATE INDEX IF NOT EXISTS idx_gift_codes_code ON gift_codes(code);
CREATE INDEX IF NOT EXISTS idx_gift_codes_redeemed ON gift_codes(redeemed_by_user_id) WHERE redeemed_by_user_id IS NOT NULL;
