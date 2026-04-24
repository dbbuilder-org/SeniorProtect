/**
 * Daily reminder cron job — runs at 9:00 AM every day.
 * Sends push, email, and SMS reminders to premium users who haven't
 * answered a Legacy question in the past 20 hours.
 */
import cron from 'node-cron';
import { sendDailyReminders } from '../services/notifications/reminderService.js';

export function startDailyReminderJob(): void {
  // Run at the top of every hour — reminderService filters by each user's preferred hour.
  // This lets us honor per-user reminderHour preferences (stored in notification_preferences).
  cron.schedule('0 * * * *', async () => {
    await sendDailyReminders();
  });

  console.log('[dailyReminder] Scheduled — runs hourly, filters by each user\'s preferred reminder hour');
}
