import { query } from '../../config/database.js';
import { cache } from '../../config/redis.js';
import { legacyQuestions } from '../../db/legacyQuestions.js';

const NEXT_QUESTION_TTL = 5 * 60; // 5 minutes
function nextQuestionKey(userId: string) { return `legacy:next:${userId}`; }

/** Invalidate cached next-question for a user — call after any response is saved */
export async function invalidateNextQuestionCache(userId: string): Promise<void> {
  await cache.del(nextQuestionKey(userId));
}

export async function seedLegacyQuestions(): Promise<{ inserted: number; skipped: number }> {
  let inserted = 0;
  let skipped = 0;

  for (const q of legacyQuestions) {
    const result = await query(
      `INSERT INTO legacy_questions
         (category, question_text, voice_only, follow_up_hints, emotional_weight,
          estimated_minutes, tags, served_after_count, is_active, display_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (display_order) DO NOTHING`,
      [
        q.category,
        q.questionText,
        q.voiceOnly,
        q.followUpHints,
        q.emotionalWeight,
        q.estimatedMinutes,
        q.tags,
        q.servedAfterCount,
        true,
        q.displayOrder,
      ]
    );
    if (result.rowCount && result.rowCount > 0) inserted++;
    else skipped++;
  }

  return { inserted, skipped };
}

/**
 * Get the next unanswered question for a user.
 * Rules:
 *   - voiceOnly questions require questionsAnswered >= servedAfterCount
 *   - servedAfterCount > 0 questions require questionsAnswered >= servedAfterCount
 *   - Skip questions the user has already answered
 *   - Return in display_order sequence
 */
export async function getNextQuestion(userId: string): Promise<Record<string, unknown> | null> {
  // Cache check
  const cacheKey = nextQuestionKey(userId);
  const cached = await cache.get(cacheKey);
  if (cached) {
    return JSON.parse(cached);
  }

  // Get the user's session to know how many questions they've answered
  const sessionResult = await query(
    `SELECT questions_answered FROM legacy_sessions WHERE user_id = $1`,
    [userId]
  );
  const answeredCount = sessionResult.rows[0]?.questions_answered ?? 0;

  const result = await query(
    `SELECT q.id, q.category, q.question_text, q.audio_asset_path,
            q.voice_only, q.follow_up_hints, q.emotional_weight,
            q.estimated_minutes, q.tags, q.served_after_count, q.display_order
     FROM legacy_questions q
     WHERE q.is_active = TRUE
       AND q.served_after_count <= $2
       AND q.id NOT IN (
         SELECT question_id FROM legacy_responses WHERE user_id = $1
       )
     ORDER BY q.display_order ASC
     LIMIT 1`,
    [userId, answeredCount]
  );

  const question = result.rows[0] ?? null;
  await cache.set(cacheKey, JSON.stringify(question), NEXT_QUESTION_TTL);
  return question;
}

export async function getQuestionById(questionId: number): Promise<Record<string, unknown> | null> {
  const result = await query(
    `SELECT id, category, question_text, audio_asset_path, voice_only,
            follow_up_hints, emotional_weight, estimated_minutes, tags, display_order
     FROM legacy_questions WHERE id = $1 AND is_active = TRUE`,
    [questionId]
  );
  return result.rows[0] ?? null;
}

export async function getOrCreateSession(userId: string): Promise<Record<string, unknown>> {
  await query(
    `INSERT INTO legacy_sessions (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
    [userId]
  );
  const result = await query(
    `SELECT id, user_id, questions_answered, personality_profile,
            profile_generated_at, last_active_at
     FROM legacy_sessions WHERE user_id = $1`,
    [userId]
  );
  return result.rows[0];
}

export async function incrementSessionCount(userId: string): Promise<number> {
  const result = await query<{ questions_answered: number }>(
    `UPDATE legacy_sessions
     SET questions_answered = questions_answered + 1, last_active_at = NOW()
     WHERE user_id = $1
     RETURNING questions_answered`,
    [userId]
  );
  return result.rows[0]?.questions_answered ?? 0;
}
