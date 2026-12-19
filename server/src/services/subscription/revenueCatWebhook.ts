import { createHmac } from 'crypto';
import { env } from '../../config/env.js';
import { upgradeUser, downgradeUser } from './subscriptionService.js';
import { query } from '../../config/database.js';

interface RevenueCatEvent {
  event: {
    type: string;
    app_user_id: string;
    expiration_at_ms?: number;
  };
}

export function verifyRevenueCatSignature(body: string, signature: string): boolean {
  if (!env.revenuecatWebhookSecret) {
    // If no secret configured, skip verification (dev/test environments)
    console.warn('[revenueCat] Webhook secret not configured — skipping signature verification');
    return true;
  }

  const expected = createHmac('sha256', env.revenuecatWebhookSecret)
    .update(body)
    .digest('hex');

  return signature === expected;
}

export async function handleRevenueCatWebhook(event: RevenueCatEvent): Promise<void> {
  const { type, app_user_id, expiration_at_ms } = event.event;

  // RevenueCat app_user_id is our Clerk userId
  const userId = app_user_id;

  // Verify user exists in our DB
  const userResult = await query('SELECT id FROM users WHERE id = $1', [userId]);
  if (userResult.rows.length === 0) {
    console.warn(`[revenueCat] Unknown user ${userId} in webhook event ${type}`);
    return;
  }

  switch (type) {
    case 'INITIAL_PURCHASE':
    case 'RENEWAL': {
      const daysUntilExpiry = expiration_at_ms
        ? Math.ceil((expiration_at_ms - Date.now()) / (24 * 60 * 60 * 1000))
        : 31; // default 1 month
      await upgradeUser(userId, Math.max(daysUntilExpiry, 1));
      console.log(`[revenueCat] User ${userId} upgraded via ${type}`);
      break;
    }

    case 'CANCELLATION':
      // User cancelled but keep access until expiry — don't downgrade immediately
      // Their subscription_expires_at already reflects this
      console.log(`[revenueCat] User ${userId} cancelled — access until expiry`);
      break;

    case 'EXPIRATION':
    case 'REFUND':
      await downgradeUser(userId);
      console.log(`[revenueCat] User ${userId} downgraded via ${type}`);
      break;

    default:
      console.log(`[revenueCat] Unhandled event type: ${type}`);
  }
}
