import { Resend } from 'resend';
import { env } from '../../config/env.js';

const FROM_ADDRESS = 'SeniorProtect <noreply@servicevision.net>';

let resend: Resend | null = null;

function getResend(): Resend | null {
  if (!env.resendApiKey) return null;
  if (!resend) {
    resend = new Resend(env.resendApiKey);
  }
  return resend;
}

export async function sendWelcomeEmail(email: string, name: string): Promise<void> {
  const client = getResend();
  if (!client) return;

  await client.emails.send({
    from: FROM_ADDRESS,
    to: email,
    subject: 'Welcome to SeniorProtect!',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px;">
        <h1 style="color: #1565C0; font-size: 24px;">Welcome to SeniorProtect!</h1>
        <p style="font-size: 18px; line-height: 1.6; color: #333;">
          Hi ${name},
        </p>
        <p style="font-size: 18px; line-height: 1.6; color: #333;">
          Thank you for joining SeniorProtect — your trusted companion for staying safe online.
        </p>
        <p style="font-size: 18px; line-height: 1.6; color: #333;">
          You can now check emails, text messages, and links for potential scams. We're here to help
          you navigate the internet with confidence.
        </p>
        <p style="font-size: 18px; line-height: 1.6; color: #333;">
          Remember: there's no shame in being cautious. Checking something suspicious is always the smart thing to do.
        </p>
        <p style="font-size: 16px; color: #666; margin-top: 32px;">
          — The SeniorProtect Team
        </p>
      </div>
    `,
  });
}

export async function sendFamilyNotificationEmail(
  notifyEmail: string,
  ownerName: string,
  questionText: string,
  previewText: string,
  shareToken: string
): Promise<void> {
  const client = getResend();
  if (!client) return;

  const shareUrl = `https://seniorprotect-api.onrender.com/share/${shareToken}`;
  const preview = previewText.slice(0, 120) + (previewText.length > 120 ? '...' : '');

  await client.emails.send({
    from: FROM_ADDRESS,
    to: notifyEmail,
    subject: `${ownerName || 'Someone'} just added a new memory to their story`,
    html: `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 24px; background: #FAFAFA;">
        <h1 style="color: #4A148C; font-size: 24px; margin-bottom: 4px;">${ownerName || 'Your loved one'} added a new memory</h1>
        <p style="font-size: 16px; color: #757575; margin-top: 0; margin-bottom: 24px;">A question about their life</p>

        <div style="background: #FFFFFF; border-radius: 12px; padding: 24px; border-left: 4px solid #7B1FA2; margin-bottom: 24px;">
          <p style="font-size: 14px; color: #9E9E9E; font-style: italic; margin: 0 0 8px 0;">${questionText}</p>
          <p style="font-size: 18px; color: #212121; line-height: 1.7; margin: 0;">"${preview}"</p>
        </div>

        <a href="${shareUrl}" style="display: inline-block; background: #7B1FA2; color: #FFFFFF; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-size: 16px; font-weight: bold;">
          Read Their Full Story →
        </a>

        <p style="font-size: 13px; color: #9E9E9E; margin-top: 32px;">
          This story was preserved with SeniorProtect — the app that protects seniors online and captures their life memories.
        </p>
      </div>
    `,
  });
}

export async function sendDailyReminderEmail(
  email: string,
  name: string,
  questionText: string,
  questionsAnswered: number
): Promise<void> {
  const client = getResend();
  if (!client) return;

  const firstName = name?.split(' ')[0] || 'Friend';
  const milestone = questionsAnswered > 0
    ? `<p style="font-size: 16px; color: #7B1FA2; margin: 0 0 20px 0;">
        You've shared <strong>${questionsAnswered}</strong> memor${questionsAnswered === 1 ? 'y' : 'ies'} so far — keep going!
       </p>`
    : `<p style="font-size: 16px; color: #7B1FA2; margin: 0 0 20px 0;">
        Your first memory is waiting to be written. It only takes a few minutes.
       </p>`;

  await client.emails.send({
    from: FROM_ADDRESS,
    to: email,
    subject: `${firstName}, your daily memory question is waiting`,
    html: `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 24px; background: #FAFAFA;">
        <h1 style="color: #4A148C; font-size: 26px; margin-bottom: 4px;">Your Story, One Memory at a Time</h1>
        <p style="font-size: 18px; color: #333; margin: 0 0 16px 0;">Hi ${firstName},</p>
        ${milestone}
        <div style="background: #FFFFFF; border-radius: 12px; padding: 24px; border-left: 4px solid #7B1FA2; margin-bottom: 24px;">
          <p style="font-size: 14px; color: #9E9E9E; font-style: italic; margin: 0 0 8px 0;">Today's question:</p>
          <p style="font-size: 20px; color: #212121; line-height: 1.5; margin: 0; font-weight: bold;">"${questionText}"</p>
        </div>
        <p style="font-size: 16px; color: #555; margin-bottom: 24px; line-height: 1.6;">
          Open the SeniorProtect app and tap <strong>My Story</strong> to answer. You can speak your answer or type it — whatever feels natural.
        </p>
        <div style="text-align: center; margin: 32px 0;">
          <span style="display: inline-block; background: #7B1FA2; color: #FFFFFF; padding: 16px 40px; border-radius: 10px; font-size: 18px; font-weight: bold;">
            Open My Story →
          </span>
        </div>
        <p style="font-size: 13px; color: #9E9E9E; margin-top: 32px; border-top: 1px solid #E0E0E0; padding-top: 16px;">
          You're receiving this because you enabled daily reminders in SeniorProtect.
          To turn them off, open the app → Settings → Notifications.
        </p>
      </div>
    `,
  });
}

export async function sendStreakEmail(
  email: string,
  name: string,
  streakDays: number
): Promise<void> {
  const client = getResend();
  if (!client) return;

  const firstName = name?.split(' ')[0] || 'Friend';

  await client.emails.send({
    from: FROM_ADDRESS,
    to: email,
    subject: `${firstName}, you've answered for ${streakDays} days in a row!`,
    html: `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 24px; background: #FAFAFA;">
        <h1 style="color: #4A148C; font-size: 26px; margin-bottom: 4px;">🎉 ${streakDays}-Day Streak!</h1>
        <p style="font-size: 18px; color: #333; margin: 0 0 16px 0;">Hi ${firstName},</p>
        <p style="font-size: 18px; color: #333; line-height: 1.6; margin-bottom: 24px;">
          You've shared a memory for <strong>${streakDays} days in a row</strong>. That's remarkable dedication to preserving your story.
        </p>
        <p style="font-size: 16px; color: #555; margin-bottom: 0; line-height: 1.6;">
          Your family will treasure every word. Keep going — one question at a time.
        </p>
        <p style="font-size: 13px; color: #9E9E9E; margin-top: 32px;">— The SeniorProtect Team</p>
      </div>
    `,
  });
}

export async function sendDangerAlertEmail(
  email: string,
  name: string,
  summary: string,
  contentType: string
): Promise<void> {
  const client = getResend();
  if (!client) return;

  await client.emails.send({
    from: FROM_ADDRESS,
    to: email,
    subject: `⚠️ SeniorProtect: Dangerous ${contentType} detected`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px;">
        <h1 style="color: #B71C1C; font-size: 24px;">⚠️ Danger Alert</h1>
        <p style="font-size: 18px; line-height: 1.6; color: #333;">
          Hi ${name},
        </p>
        <p style="font-size: 18px; line-height: 1.6; color: #333;">
          A ${contentType} you just checked was flagged as <strong style="color: #B71C1C;">dangerous</strong>.
        </p>
        <div style="background: #FFEBEE; padding: 16px; border-radius: 8px; margin: 16px 0;">
          <p style="font-size: 18px; line-height: 1.6; color: #B71C1C; margin: 0;">
            ${summary}
          </p>
        </div>
        <p style="font-size: 18px; line-height: 1.6; color: #333;">
          <strong>Do not</strong> click any links, reply, or share personal information. If you've already
          responded, contact your bank or the relevant service immediately.
        </p>
        <p style="font-size: 16px; color: #666; margin-top: 32px;">
          — The SeniorProtect Team
        </p>
      </div>
    `,
  });
}
