/**
 * AI enrichment for Legacy responses and personality profiles.
 *
 * Per-response (Haiku): ai_summary, emotional_tone, key_quotes, personality_tags
 * Profile (Sonnet):     narrative, traits, themes stored in legacy_sessions.personality_profile
 *
 * All functions are best-effort — callers must never await or throw on failure.
 */

import Anthropic from '@anthropic-ai/sdk';
import { env } from '../../config/env.js';
import { query } from '../../config/database.js';
import { cache } from '../../config/redis.js';
import type { PersonalityProfile } from '@senior-protect/shared';
import { extractAndCacheBehaviorProfile } from './behaviorExtractor.js';

const PROFILE_CACHE_TTL = 60 * 60; // 1 hour
function profileKey(userId: string) { return `legacy:profile:${userId}`; }

const HAIKU = 'claude-haiku-4-5-20251001';
const SONNET = 'claude-sonnet-4-6';

function client(): Anthropic {
  return new Anthropic({ apiKey: env.anthropicApiKey });
}

/** Strip markdown fences and parse JSON; returns null on any failure */
function safeJson<T>(text: string): T | null {
  try {
    const cleaned = text.replace(/^```(?:json)?\s*/m, '').replace(/\s*```\s*$/m, '').trim();
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

/**
 * Enrich a single legacy response with Haiku-generated metadata.
 * Fire-and-forget safe: never throws.
 */
export async function enrichResponse(
  responseId: number,
  questionText: string,
  responseText: string
): Promise<void> {
  if (!env.anthropicApiKey) return;
  // Skip very short answers — not enough material
  if (!responseText || responseText.trim().length < 30) return;

  try {
    const msg = await client().messages.create({
      model: HAIKU,
      max_tokens: 512,
      messages: [
        {
          role: 'user',
          content: `You are helping preserve a senior's life story. They answered a memory question.

Question: ${questionText}

Their answer: ${responseText}

Reply with JSON only — no other text:
{
  "summary": "1–2 warm, specific sentences capturing the heart of what they shared",
  "emotional_tone": "single word — one of: nostalgic, joyful, reflective, proud, bittersweet, grateful, humorous, wistful, determined, peaceful",
  "key_quotes": ["exact phrase from their answer", "another if present"],
  "personality_tags": ["trait1", "trait2", "trait3"]
}`,
        },
      ],
    });

    const text = msg.content[0].type === 'text' ? msg.content[0].text : '';
    const parsed = safeJson<{
      summary?: string;
      emotional_tone?: string;
      key_quotes?: string[];
      personality_tags?: string[];
    }>(text);

    if (!parsed) return;

    await query(
      `UPDATE legacy_responses
       SET ai_summary    = $1,
           emotional_tone = $2,
           key_quotes     = $3,
           personality_tags = $4
       WHERE id = $5`,
      [
        (parsed.summary ?? '').slice(0, 1000) || null,
        (parsed.emotional_tone ?? '').slice(0, 50) || null,
        (parsed.key_quotes ?? []).slice(0, 3),
        JSON.stringify((parsed.personality_tags ?? []).slice(0, 6)),
        responseId,
      ]
    );
  } catch {
    // Silently ignore — enrichment must never break the response save flow
  }
}

/**
 * Generate (or regenerate) a full personality profile with Sonnet.
 * Returns the profile on success, null on any failure or insufficient data.
 * Updates legacy_sessions directly.
 */
export async function generatePersonalityProfile(userId: string): Promise<PersonalityProfile | null> {
  if (!env.anthropicApiKey) return null;

  const responsesResult = await query(
    `SELECT r.response_text, q.question_text, q.category
     FROM legacy_responses r
     JOIN legacy_questions q ON q.id = r.question_id
     WHERE r.user_id = $1
       AND r.is_private = FALSE
       AND r.response_text IS NOT NULL
       AND length(trim(r.response_text)) >= 30
     ORDER BY r.responded_at ASC`,
    [userId]
  );

  const rows = responsesResult.rows;
  if (rows.length < 5) return null;

  const formatted = rows
    .map((r) => `[${r.category}] ${r.question_text}\n${r.response_text}`)
    .join('\n\n---\n\n');

  try {
    const msg = await client().messages.create({
      model: SONNET,
      max_tokens: 1800,
      messages: [
        {
          role: 'user',
          content: `You are a warm, thoughtful biographer. Based on someone's answers to memory questions, write a personal portrait that makes them feel truly seen and understood. Be specific — reference real things they said. Avoid generic phrases.

Here are their memories (${rows.length} answers):

${formatted}

Reply with JSON only:
{
  "narrative": "3–4 sentences in warm third-person about who this person is. Reference specific details from their answers. This is the first thing they will read about themselves — make it meaningful.",
  "traits": [
    { "label": "Short trait name", "description": "One sentence tying this trait to something they actually said." }
  ],
  "themes": ["recurring theme 1", "recurring theme 2", "recurring theme 3"]
}

Rules:
- narrative: Specific, warm, no clichés. Name real things.
- traits: 4–6 traits, each grounded in their actual words.
- themes: 3–6 recurring life themes (e.g. "family loyalty", "quiet resilience", "joy in ordinary moments").`,
        },
      ],
    });

    const text = msg.content[0].type === 'text' ? msg.content[0].text : '';
    const parsed = safeJson<{
      narrative?: string;
      traits?: { label: string; description: string }[];
      themes?: string[];
    }>(text);

    if (!parsed?.narrative) return null;

    const profile: PersonalityProfile = {
      generatedAt: new Date().toISOString(),
      narrative: parsed.narrative,
      traits: (parsed.traits ?? []).slice(0, 8),
      themes: (parsed.themes ?? []).slice(0, 8),
      questionsAnswered: rows.length,
    };

    await query(
      `UPDATE legacy_sessions
       SET personality_profile = $1, profile_generated_at = NOW()
       WHERE user_id = $2`,
      [JSON.stringify(profile), userId]
    );

    // Kick off behavior profile extraction for impersonation detection (fire-and-forget)
    extractAndCacheBehaviorProfile(userId).catch(() => {});

    return profile;
  } catch {
    return null;
  }
}

/**
 * Get the current personality profile for a user (from Redis cache → DB, no AI call).
 */
export async function getPersonalityProfile(userId: string): Promise<{
  profile: PersonalityProfile | null;
  profileGeneratedAt: string | null;
  responsesWithText: number;
}> {
  // Check Redis cache first
  const cached = await cache.get(profileKey(userId));
  if (cached) {
    return JSON.parse(cached);
  }

  const [sessionResult, countResult] = await Promise.all([
    query(
      `SELECT personality_profile, profile_generated_at FROM legacy_sessions WHERE user_id = $1`,
      [userId]
    ),
    query(
      `SELECT COUNT(*) FROM legacy_responses
       WHERE user_id = $1 AND is_private = FALSE
         AND response_text IS NOT NULL AND length(trim(response_text)) >= 30`,
      [userId]
    ),
  ]);

  const session = sessionResult.rows[0];
  const responsesWithText = parseInt(countResult.rows[0]?.count ?? '0', 10);

  const result = {
    profile: session?.personality_profile ?? null,
    profileGeneratedAt: session?.profile_generated_at ?? null,
    responsesWithText,
  };

  // Cache for 1 hour (invalidated by responseService on each new answer)
  await cache.set(profileKey(userId), JSON.stringify(result), PROFILE_CACHE_TTL);

  return result;
}
