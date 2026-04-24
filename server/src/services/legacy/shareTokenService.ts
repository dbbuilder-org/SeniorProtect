import { randomBytes } from 'crypto';
import { query } from '../../config/database.js';
import type { CreateShareTokenInput } from '@senior-protect/shared';

function generateToken(): string {
  return randomBytes(24).toString('base64url');
}

export async function createShareToken(
  userId: string,
  input: CreateShareTokenInput
): Promise<Record<string, unknown>> {
  const token = generateToken();
  let expiresAt: Date | null = null;
  if (input.expiresInDays) {
    expiresAt = new Date(Date.now() + input.expiresInDays * 86400 * 1000);
  }

  const result = await query(
    `INSERT INTO legacy_share_tokens (user_id, token, label, notify_email, expires_at)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, token, label, notify_email, expires_at, view_count, created_at`,
    [userId, token, input.label ?? null, input.notifyEmail ?? null, expiresAt]
  );
  return result.rows[0];
}

export async function getUserShareTokens(userId: string): Promise<Record<string, unknown>[]> {
  const result = await query(
    `SELECT id, token, label, notify_email, expires_at, view_count, created_at
     FROM legacy_share_tokens WHERE user_id = $1 ORDER BY created_at DESC`,
    [userId]
  );
  return result.rows;
}

export async function deleteShareToken(userId: string, tokenId: number): Promise<boolean> {
  const result = await query(
    `DELETE FROM legacy_share_tokens WHERE id = $1 AND user_id = $2`,
    [tokenId, userId]
  );
  return (result.rowCount ?? 0) > 0;
}

/**
 * Resolves a public share token → returns that user's public responses.
 * Increments view_count and checks expiry.
 */
export async function resolveShareToken(token: string): Promise<{
  responses: Record<string, unknown>[];
  ownerName: string | null;
} | null> {
  const tokenResult = await query(
    `SELECT t.id, t.user_id, t.expires_at
     FROM legacy_share_tokens t
     WHERE t.token = $1`,
    [token]
  );

  if (!tokenResult.rows[0]) return null;

  const row = tokenResult.rows[0];
  if (row.expires_at && new Date(row.expires_at as string) < new Date()) {
    return null; // expired
  }

  // Bump view count
  await query(`UPDATE legacy_share_tokens SET view_count = view_count + 1 WHERE id = $1`, [row.id]);

  // Fetch public responses
  const responsesResult = await query(
    `SELECT r.id, r.question_id, q.question_text, q.category,
            r.response_text, r.audio_duration_seconds, r.ai_summary,
            r.key_quotes, r.emotional_tone, r.responded_at
     FROM legacy_responses r
     JOIN legacy_questions q ON q.id = r.question_id
     WHERE r.user_id = $1 AND r.is_private = FALSE
     ORDER BY r.responded_at DESC`,
    [row.user_id]
  );

  const ownerResult = await query(
    `SELECT display_name FROM users WHERE id = $1`,
    [row.user_id]
  );

  return {
    responses: responsesResult.rows,
    ownerName: ownerResult.rows[0]?.display_name ?? null,
  };
}
