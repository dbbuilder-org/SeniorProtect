import { query } from '../../config/database.js';
import { cache } from '../../config/redis.js';
import type { CreateLegacyResponseInput, UpdateLegacyResponseInput } from '@senior-protect/shared';
import { incrementSessionCount, invalidateNextQuestionCache } from './questionService.js';
import { enrichResponse, generatePersonalityProfile } from './aiEnrichment.js';
import { sendFamilyNotificationEmail } from '../email/emailService.js';

function profileCacheKey(userId: string) { return `legacy:profile:${userId}`; }

export async function saveResponse(
  userId: string,
  input: CreateLegacyResponseInput
): Promise<Record<string, unknown>> {
  const result = await query(
    `INSERT INTO legacy_responses
       (user_id, question_id, response_text, audio_duration_seconds, is_private, responded_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (user_id, question_id) DO UPDATE SET
       response_text = EXCLUDED.response_text,
       audio_duration_seconds = EXCLUDED.audio_duration_seconds,
       is_private = EXCLUDED.is_private,
       responded_at = NOW()
     RETURNING id, user_id, question_id, response_text, audio_duration_seconds,
               ai_summary, key_quotes, emotional_tone, is_private, responded_at`,
    [
      userId,
      input.questionId,
      input.responseText ?? null,
      input.audioDurationSeconds ?? null,
      input.isPrivate ?? false,
    ]
  );

  const row = result.rows[0];

  // Invalidate caches — next question changes after every answer
  await Promise.all([
    invalidateNextQuestionCache(userId),
    cache.del(profileCacheKey(userId)),
  ]);

  // Bump session counter (gate logic)
  const newCount = await incrementSessionCount(userId);

  // Fire-and-forget: enrich this response with Haiku
  const responseText = input.responseText ?? '';
  if (responseText.trim().length >= 30) {
    // Fetch question text for the prompt (async, no await)
    query(`SELECT question_text FROM legacy_questions WHERE id = $1`, [input.questionId])
      .then(({ rows }) => {
        if (rows[0]) {
          enrichResponse(row.id as number, rows[0].question_text as string, responseText);
        }
      })
      .catch(() => {});
  }

  // Fire-and-forget: auto-generate personality profile at multiples of 5 answers
  if (newCount > 0 && newCount % 5 === 0) {
    generatePersonalityProfile(userId).catch(() => {});
  }

  // Fire-and-forget: notify family members watching via share tokens
  const responseTextForNotify = input.responseText ?? '';
  if (responseTextForNotify.trim().length >= 30 && !(input.isPrivate)) {
    notifyFamilyWatchers(userId, input.questionId, responseTextForNotify).catch(() => {});
  }

  return row;
}

/** Notify all family watchers (share tokens with notify_email) of a new memory */
async function notifyFamilyWatchers(
  userId: string,
  questionId: number,
  responseText: string
): Promise<void> {
  try {
    const [tokenResult, questionResult, ownerResult] = await Promise.all([
      query(
        `SELECT token, notify_email FROM legacy_share_tokens
         WHERE user_id = $1 AND notify_email IS NOT NULL
           AND (expires_at IS NULL OR expires_at > NOW())`,
        [userId]
      ),
      query(`SELECT question_text FROM legacy_questions WHERE id = $1`, [questionId]),
      query(`SELECT display_name FROM users WHERE id = $1`, [userId]),
    ]);

    const tokens = tokenResult.rows;
    if (tokens.length === 0) return;

    const questionText = (questionResult.rows[0]?.question_text as string) ?? '';
    const ownerName = (ownerResult.rows[0]?.display_name as string) ?? '';

    for (const t of tokens) {
      await sendFamilyNotificationEmail(
        t.notify_email as string,
        ownerName,
        questionText,
        responseText,
        t.token as string
      ).catch(() => {});
    }
  } catch {
    // Always silent — must not affect the response save
  }
}

export async function updateResponse(
  userId: string,
  responseId: number,
  input: UpdateLegacyResponseInput
): Promise<Record<string, unknown> | null> {
  const setClauses: string[] = [];
  const params: unknown[] = [];
  let idx = 1;

  if (input.responseText !== undefined) {
    setClauses.push(`response_text = $${idx++}`);
    params.push(input.responseText);
  }
  if (input.isPrivate !== undefined) {
    setClauses.push(`is_private = $${idx++}`);
    params.push(input.isPrivate);
  }

  if (setClauses.length === 0) return null;

  params.push(responseId, userId);
  const result = await query(
    `UPDATE legacy_responses SET ${setClauses.join(', ')}
     WHERE id = $${idx++} AND user_id = $${idx}
     RETURNING id, user_id, question_id, response_text, audio_duration_seconds,
               ai_summary, key_quotes, emotional_tone, is_private, responded_at`,
    params
  );
  return result.rows[0] ?? null;
}

export async function getUserResponses(
  userId: string,
  includePrivate = true
): Promise<Record<string, unknown>[]> {
  const result = await query(
    `SELECT r.id, r.question_id, q.question_text, q.category,
            r.response_text, r.audio_duration_seconds, r.ai_summary,
            r.key_quotes, r.emotional_tone, r.is_private, r.responded_at
     FROM legacy_responses r
     JOIN legacy_questions q ON q.id = r.question_id
     WHERE r.user_id = $1 ${includePrivate ? '' : 'AND r.is_private = FALSE'}
     ORDER BY r.responded_at DESC`,
    [userId]
  );
  return result.rows;
}

export async function getResponseById(
  userId: string,
  responseId: number
): Promise<Record<string, unknown> | null> {
  const result = await query(
    `SELECT r.id, r.question_id, q.question_text, q.category,
            r.response_text, r.audio_duration_seconds, r.ai_summary,
            r.key_quotes, r.emotional_tone, r.is_private, r.responded_at
     FROM legacy_responses r
     JOIN legacy_questions q ON q.id = r.question_id
     WHERE r.user_id = $1 AND r.id = $2`,
    [userId, responseId]
  );
  return result.rows[0] ?? null;
}
