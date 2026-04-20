import { randomBytes } from 'crypto';
import { query } from '../../config/database.js';
import { upgradeUser } from './subscriptionService.js';
import type { GiftCodeRedeemResult } from '@senior-protect/shared';

export function generateGiftCode(): string {
  // 16 bytes = 32 hex chars, formatted as XXXX-XXXX-XXXX-XXXX for readability
  const raw = randomBytes(8).toString('hex').toUpperCase();
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
}

export async function createGiftCode(
  durationMonths: number,
  purchasedByEmail?: string,
  stripePaymentIntentId?: string
): Promise<string> {
  const code = generateGiftCode();

  await query(
    `INSERT INTO gift_codes (code, duration_months, purchased_by_email, stripe_payment_intent_id)
     VALUES ($1, $2, $3, $4)`,
    [code, durationMonths, purchasedByEmail || null, stripePaymentIntentId || null]
  );

  return code;
}

export async function redeemGiftCode(userId: string, code: string): Promise<GiftCodeRedeemResult> {
  const normalizedCode = code.trim().toUpperCase();

  const result = await query(
    'SELECT * FROM gift_codes WHERE code = $1',
    [normalizedCode]
  );

  if (result.rows.length === 0) {
    throw new Error('Gift code not found');
  }

  const giftCode = result.rows[0];

  if (giftCode.redeemed_by_user_id) {
    throw new Error('This gift code has already been redeemed');
  }

  // Mark as redeemed
  await query(
    'UPDATE gift_codes SET redeemed_by_user_id = $1, redeemed_at = NOW() WHERE code = $2',
    [userId, normalizedCode]
  );

  // Upgrade the user (gift codes are 30 days per month)
  const durationDays = giftCode.duration_months * 30;
  const status = await upgradeUser(userId, durationDays);

  return { success: true, expiresAt: status.expiresAt! };
}
