import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { query } from '../config/database.js';
import { cache } from '../config/redis.js';
import { env } from '../config/env.js';
import { updateProfileSchema } from '@senior-protect/shared';

const STATS_CACHE_TTL = 15 * 60; // 15 minutes
function statsKey(userId: string) { return `user:stats:${userId}`; }

interface NotificationPreferences {
  email: boolean;
  push: boolean;
  sms: boolean;
  phone: string | null;
  reminderHour: number;
}

const router = Router();

// GET /api/v1/user/checks?limit=5 — recent threat checks for authenticated user
router.get('/checks', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit as string) || 5, 1), 50);

    const result = await query(
      `SELECT id, content_type, threat_level, summary, created_at
       FROM threat_checks
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [req.userId, limit]
    );

    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/user/statistics — aggregated check counts
router.get('/statistics', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const cacheKey = statsKey(req.userId!);
    const cached = await cache.get(cacheKey);
    if (cached) {
      res.json(JSON.parse(cached));
      return;
    }

    const result = await query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE threat_level = 'safe')::int AS safe,
         COUNT(*) FILTER (WHERE threat_level = 'caution')::int AS caution,
         COUNT(*) FILTER (WHERE threat_level = 'danger')::int AS danger
       FROM threat_checks
       WHERE user_id = $1`,
      [req.userId]
    );

    const row = result.rows[0];
    const stats = {
      total: row.total,
      safe: row.safe,
      caution: row.caution,
      danger: row.danger,
      threatsCaught: row.caution + row.danger,
    };

    await cache.set(cacheKey, JSON.stringify(stats), STATS_CACHE_TTL);
    res.json(stats);
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/user/profile — return user profile including zip
router.get('/profile', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await query(
      'SELECT id, email, display_name, zip_code, font_size_preference, created_at FROM users WHERE id = $1',
      [req.userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// PUT /api/v1/user/profile — update display name and/or font size preference
router.put('/profile', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = updateProfileSchema.parse(req.body);

    const setClauses: string[] = [];
    const params: unknown[] = [];
    let idx = 1;

    if (input.displayName !== undefined) {
      setClauses.push(`display_name = $${idx++}`);
      params.push(input.displayName);
    }
    if (input.fontSizePreference !== undefined) {
      setClauses.push(`font_size_preference = $${idx++}`);
      params.push(input.fontSizePreference);
    }

    params.push(req.userId);
    const result = await query(
      `UPDATE users SET ${setClauses.join(', ')} WHERE id = $${idx}
       RETURNING id, email, display_name, zip_code, font_size_preference, created_at`,
      params
    );

    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/user/account — GDPR/CCPA right to erasure
// Deletes: DB record (cascade handles all user data) + Clerk account
router.delete('/account', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId!;

    // 1. Delete from local DB — FK cascades remove all legacy data, checks, etc.
    await query('DELETE FROM users WHERE id = $1', [userId]);

    // 2. Invalidate caches
    await Promise.all([
      cache.del(statsKey(userId)),
    ]);

    // 3. Delete from Clerk (fire-and-forget — DB deletion is the authoritative step)
    if (env.clerkSecretKey) {
      import('@clerk/express').then(({ createClerkClient }) => {
        const clerk = createClerkClient({ secretKey: env.clerkSecretKey });
        return clerk.users.deleteUser(userId);
      }).catch((err) => {
        console.error('[account] Clerk deletion failed (DB already deleted):', err);
      });
    }

    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

// PUT /api/v1/user/zip — set zip code
router.put('/zip', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { zipCode } = req.body;

    if (!zipCode || typeof zipCode !== 'string' || !/^\d{5}(-\d{4})?$/.test(zipCode.trim())) {
      res.status(400).json({ error: 'Valid US zip code required (e.g., 02101 or 02101-1234)' });
      return;
    }

    const zip = zipCode.trim().slice(0, 5); // Store just the 5-digit part

    await query(
      'UPDATE users SET zip_code = $1 WHERE id = $2',
      [zip, req.userId]
    );

    res.json({ zipCode: zip });
  } catch (err) {
    next(err);
  }
});

// PUT /api/v1/user/push-token — register or update Expo push token
router.put('/push-token', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { token } = req.body;

    if (!token || typeof token !== 'string') {
      res.status(400).json({ error: 'token is required' });
      return;
    }

    // Basic Expo push token validation
    if (!token.startsWith('ExponentPushToken[') && !token.startsWith('ExpoPushToken[')) {
      res.status(400).json({ error: 'Invalid Expo push token format' });
      return;
    }

    await query('UPDATE users SET push_token = $1 WHERE id = $2', [token, req.userId]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/user/notifications — get notification preferences
router.get('/notifications', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await query<{ notification_preferences: NotificationPreferences }>(
      'SELECT notification_preferences FROM users WHERE id = $1',
      [req.userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const raw = (result.rows[0].notification_preferences ?? {}) as Partial<NotificationPreferences>;
    const prefs: NotificationPreferences = {
      email:        raw.email        ?? true,
      push:         raw.push         ?? true,
      sms:          raw.sms          ?? false,
      phone:        raw.phone        ?? null,
      reminderHour: raw.reminderHour ?? 9,
    };

    res.json(prefs);
  } catch (err) {
    next(err);
  }
});

// PUT /api/v1/user/notifications — update notification preferences
router.put('/notifications', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, push, sms, phone, reminderHour } = req.body;

    // Fetch current prefs first
    const current = await query<{ notification_preferences: NotificationPreferences }>(
      'SELECT notification_preferences FROM users WHERE id = $1',
      [req.userId]
    );

    const rawExisting = (current.rows[0]?.notification_preferences ?? {}) as Partial<NotificationPreferences>;
    const existing: NotificationPreferences = {
      email:        rawExisting.email        ?? true,
      push:         rawExisting.push         ?? true,
      sms:          rawExisting.sms          ?? false,
      phone:        rawExisting.phone        ?? null,
      reminderHour: rawExisting.reminderHour ?? 9,
    };

    const updated: NotificationPreferences = {
      email: typeof email === 'boolean' ? email : existing.email,
      push: typeof push === 'boolean' ? push : existing.push,
      sms: typeof sms === 'boolean' ? sms : existing.sms,
      phone: typeof phone === 'string' ? phone.trim() || null : existing.phone,
      reminderHour: typeof reminderHour === 'number' && reminderHour >= 0 && reminderHour <= 23
        ? Math.floor(reminderHour)
        : existing.reminderHour,
    };

    await query(
      'UPDATE users SET notification_preferences = $1 WHERE id = $2',
      [JSON.stringify(updated), req.userId]
    );

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

export default router;
