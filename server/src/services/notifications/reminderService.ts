/**
 * Daily reminder orchestrator.
 * Queries premium users who haven't answered a Legacy question today,
 * then sends reminders via push, email, and/or SMS based on their preferences.
 */
import { query } from '../../config/database.js';
import { sendPushNotification } from './pushService.js';
import { sendSms } from './smsService.js';
import { sendDailyReminderEmail, sendStreakEmail } from '../email/emailService.js';

interface ReminderUser {
  id: string;
  email: string;
  display_name: string | null;
  push_token: string | null;
  notification_preferences: {
    email?: boolean;
    push?: boolean;
    sms?: boolean;
    phone?: string | null;
    reminderHour?: number;
  };
  questions_answered: number;
  last_active_at: string;
  next_question_text: string | null;
}

/**
 * Run the daily reminder for all eligible premium users.
 * Called by the cron job — never throws.
 */
export async function sendDailyReminders(): Promise<void> {
  console.log('[reminder] Starting daily reminder run...');

  try {
    const users = await getEligibleUsers();
    console.log(`[reminder] ${users.length} user(s) eligible for reminders`);

    let sent = 0;
    for (const user of users) {
      try {
        await notifyUser(user);
        sent++;
      } catch (err) {
        console.error(`[reminder] Failed for user ${user.id}:`, err);
      }
    }

    console.log(`[reminder] Done — notified ${sent}/${users.length} users`);
  } catch (err) {
    console.error('[reminder] Fatal error in sendDailyReminders:', err);
  }
}

/**
 * Returns premium users who:
 * 1. Have a legacy session (started the Legacy feature)
 * 2. Didn't answer a question in the last 20 hours
 * 3. Haven't received a daily_reminder in the last 20 hours
 */
async function getEligibleUsers(): Promise<ReminderUser[]> {
  // Current UTC hour — filter to users whose preferred reminder hour matches
  const currentHour = new Date().getUTCHours();

  const result = await query<ReminderUser>(
    `SELECT
       u.id,
       u.email,
       u.display_name,
       u.push_token,
       u.notification_preferences,
       s.questions_answered,
       s.last_active_at,
       (
         SELECT q.question_text
         FROM legacy_questions q
         WHERE q.is_active = TRUE
           AND q.served_after_count <= s.questions_answered
           AND q.id NOT IN (
             SELECT lr.question_id FROM legacy_responses lr WHERE lr.user_id = u.id
           )
         ORDER BY q.display_order
         LIMIT 1
       ) AS next_question_text
     FROM users u
     JOIN legacy_sessions s ON s.user_id = u.id
     WHERE
       -- Premium users only
       (u.subscription_tier = 'premium' OR u.subscription_expires_at > NOW())
       -- Haven't been active in the last 20 hours
       AND s.last_active_at < NOW() - INTERVAL '20 hours'
       -- Preferred reminder hour matches current UTC hour (default 9)
       AND COALESCE((u.notification_preferences->>'reminderHour')::int, 9) = $1
       -- Notifications not completely disabled
       AND (
         (u.notification_preferences->>'push')::boolean IS DISTINCT FROM FALSE
         OR (u.notification_preferences->>'email')::boolean IS DISTINCT FROM FALSE
         OR (u.notification_preferences->>'sms')::boolean IS DISTINCT FROM FALSE
       )
       -- Not already notified in the last 20 hours
       AND u.id NOT IN (
         SELECT DISTINCT nl.user_id
         FROM notification_log nl
         WHERE nl.type = 'daily_reminder'
           AND nl.sent_at > NOW() - INTERVAL '20 hours'
       )`,
    [currentHour]
  );

  return result.rows;
}

async function notifyUser(user: ReminderUser): Promise<void> {
  const prefs = user.notification_preferences ?? {};
  const questionText = user.next_question_text
    ?? "What's a memory from your past that still makes you smile?";
  const name = user.display_name ?? 'Friend';
  const firstName = name.split(' ')[0];

  const pushEnabled = prefs.push !== false && !!user.push_token;
  const emailEnabled = prefs.email !== false && !!user.email;
  const smsEnabled = prefs.sms === true && !!prefs.phone;

  const promises: Promise<void>[] = [];

  if (pushEnabled) {
    promises.push(
      sendPushNotification(user.push_token!, {
        title: `${firstName}, your daily question is waiting`,
        body: questionText.length > 80
          ? questionText.slice(0, 77) + '...'
          : questionText,
        data: { screen: 'legacy', type: 'daily_reminder' },
      }).then(() => logNotification(user.id, 'push', 'daily_reminder'))
    );
  }

  if (emailEnabled) {
    promises.push(
      sendDailyReminderEmail(user.email, name, questionText, user.questions_answered)
        .then(() => logNotification(user.id, 'email', 'daily_reminder'))
    );
  }

  if (smsEnabled) {
    const msg = `SeniorProtect: Time to share a memory! Today's question: "${questionText.slice(0, 100)}..." Open the app to answer.`;
    promises.push(
      sendSms(prefs.phone!, msg)
        .then(() => logNotification(user.id, 'sms', 'daily_reminder'))
    );
  }

  await Promise.allSettled(promises);

  // Check for streak milestones (5, 10, 30, 50, 100 days)
  const count = user.questions_answered;
  if ([5, 10, 30, 50, 100].includes(count) && emailEnabled) {
    await sendStreakEmail(user.email, name, count).catch(() => {});
    await logNotification(user.id, 'email', `streak_${count}`);
  }
}

async function logNotification(userId: string, channel: string, type: string): Promise<void> {
  await query(
    'INSERT INTO notification_log (user_id, channel, type) VALUES ($1, $2, $3)',
    [userId, channel, type]
  ).catch((err) => console.error('[reminder] Failed to log notification:', err));
}
