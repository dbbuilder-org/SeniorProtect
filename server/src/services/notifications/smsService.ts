/**
 * SMS notification service via Twilio.
 * Requires env vars: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER
 * Degrades gracefully if not configured.
 */
import { env } from '../../config/env.js';

let twilioClient: any = null;

async function getTwilioClient(): Promise<any | null> {
  if (!env.twilioAccountSid || !env.twilioAuthToken) return null;
  if (twilioClient) return twilioClient;

  try {
    const twilio = await import('twilio');
    twilioClient = (twilio.default ?? twilio)(env.twilioAccountSid, env.twilioAuthToken);
    return twilioClient;
  } catch {
    console.warn('[sms] Twilio not installed or failed to load — SMS disabled');
    return null;
  }
}

function normalizePhone(phone: string): string {
  // Strip everything except digits and leading +
  const digits = phone.replace(/[^\d+]/g, '');
  // If it's a 10-digit US number without country code, add +1
  if (/^\d{10}$/.test(digits)) return `+1${digits}`;
  return digits.startsWith('+') ? digits : `+${digits}`;
}

export async function sendSms(to: string, message: string): Promise<void> {
  const client = await getTwilioClient();
  if (!client) return;
  if (!env.twilioFromNumber) return;

  const toNorm = normalizePhone(to);

  try {
    await client.messages.create({
      body: message,
      from: env.twilioFromNumber,
      to: toNorm,
    });
    console.log(`[sms] Sent to ${toNorm.slice(0, 6)}***`);
  } catch (err: any) {
    // Don't throw — SMS is a best-effort channel
    console.error(`[sms] Failed to send to ${toNorm.slice(0, 6)}***: ${err.message}`);
  }
}
