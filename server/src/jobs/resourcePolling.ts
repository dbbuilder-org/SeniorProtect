import cron from 'node-cron';
import { query } from '../config/database.js';
import { pollZipPrefix } from '../services/resources/localResourceAgent.js';

/**
 * Daily cron job that discovers local resources for user zip prefixes.
 * Runs at 3 AM, processes up to 10 stale prefixes with 2s delay between each.
 */
export function startResourcePolling(): void {
  // Run daily at 3:00 AM
  cron.schedule('0 3 * * *', async () => {
    console.log('[resourcePolling] Starting daily resource poll');
    try {
      await pollStaleZipPrefixes();
    } catch (err) {
      console.error('[resourcePolling] Daily poll failed:', err);
    }
  });

  console.log('[resourcePolling] Resource polling cron started (daily at 3 AM)');
}

async function pollStaleZipPrefixes(): Promise<void> {
  // Find zip prefixes from users that are stale (>90 days) or never polled
  const result = await query(`
    SELECT DISTINCT LEFT(u.zip_code, 3) AS zip_prefix, MIN(u.zip_code) AS sample_zip
    FROM users u
    WHERE u.zip_code IS NOT NULL AND LENGTH(u.zip_code) >= 5
      AND LEFT(u.zip_code, 3) NOT IN (
        SELECT zpl.zip_prefix FROM zip_poll_log zpl
        WHERE zpl.last_polled_at > NOW() - INTERVAL '90 days'
      )
    LIMIT 10
  `);

  if (result.rows.length === 0) {
    console.log('[resourcePolling] No stale prefixes to poll');
    return;
  }

  console.log(`[resourcePolling] Found ${result.rows.length} stale prefix(es) to poll`);

  for (const row of result.rows) {
    try {
      await pollZipPrefix(row.zip_prefix, row.sample_zip);
    } catch (err) {
      console.error(`[resourcePolling] Failed to poll prefix ${row.zip_prefix}:`, err);
    }
    // Rate limit: 2 second delay between prefixes
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  console.log('[resourcePolling] Daily poll complete');
}
