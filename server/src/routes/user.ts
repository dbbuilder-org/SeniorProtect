import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { query } from '../config/database.js';
import { updateProfileSchema } from '@senior-protect/shared';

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
    res.json({
      total: row.total,
      safe: row.safe,
      caution: row.caution,
      danger: row.danger,
      threatsCaught: row.caution + row.danger,
    });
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

// DELETE /api/v1/user/account — delete all user data (GDPR/CCPA right to erasure)
router.delete('/account', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    // Cascade deletes threat_checks and other user data via FK constraints
    await query('DELETE FROM users WHERE id = $1', [req.userId]);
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

export default router;
