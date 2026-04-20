import { query } from '../../config/database.js';
import type { SubscriptionStatus } from '@senior-protect/shared';

export async function getUserSubscription(userId: string): Promise<SubscriptionStatus> {
  const result = await query(
    'SELECT subscription_tier, subscription_expires_at FROM users WHERE id = $1',
    [userId]
  );

  if (result.rows.length === 0) {
    return { tier: 'free', expiresAt: null, isPremium: false };
  }

  const { subscription_tier, subscription_expires_at } = result.rows[0];
  const expiresAt = subscription_expires_at ? subscription_expires_at.toISOString() : null;

  // Premium is active only if tier is premium AND not expired (or no expiry set = lifetime)
  const isPremium =
    subscription_tier === 'premium' &&
    (subscription_expires_at === null || new Date(subscription_expires_at) > new Date());

  return {
    tier: isPremium ? 'premium' : 'free',
    expiresAt,
    isPremium,
  };
}

export async function upgradeUser(userId: string, durationDays: number): Promise<SubscriptionStatus> {
  // If already premium with future expiry, extend from that date; otherwise extend from now
  const current = await query(
    'SELECT subscription_expires_at FROM users WHERE id = $1',
    [userId]
  );

  const currentExpiry = current.rows[0]?.subscription_expires_at;
  const baseDate = currentExpiry && new Date(currentExpiry) > new Date()
    ? new Date(currentExpiry)
    : new Date();

  const newExpiry = new Date(baseDate.getTime() + durationDays * 24 * 60 * 60 * 1000);

  await query(
    `UPDATE users
     SET subscription_tier = 'premium', subscription_expires_at = $1
     WHERE id = $2`,
    [newExpiry.toISOString(), userId]
  );

  return {
    tier: 'premium',
    expiresAt: newExpiry.toISOString(),
    isPremium: true,
  };
}

export async function downgradeUser(userId: string): Promise<void> {
  await query(
    `UPDATE users SET subscription_tier = 'free', subscription_expires_at = NULL WHERE id = $1`,
    [userId]
  );
}

export async function setRevenueCatUserId(userId: string, revenueCatId: string): Promise<void> {
  await query(
    'UPDATE users SET revenuecat_user_id = $1 WHERE id = $2',
    [revenueCatId, userId]
  );
}
