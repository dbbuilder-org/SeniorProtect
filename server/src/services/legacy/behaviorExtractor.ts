/**
 * Behavioral fingerprint extraction from a user's Legacy story.
 *
 * Uses Haiku to analyze personality profile + responses and produce a structured
 * BehaviorProfile that can be used for impersonation detection during threat checks.
 *
 * Extraction is triggered after personality profile generation (M6) and cached in
 * legacy_sessions.behavior_profile. No AI call happens during the actual threat check —
 * detection is rule-based against the cached profile.
 */
import Anthropic from '@anthropic-ai/sdk';
import { env } from '../../config/env.js';
import { query } from '../../config/database.js';

const HAIKU = 'claude-haiku-4-5-20251001';

export interface BehaviorProfile {
  extractedAt: string;
  /** First names mentioned as family ("my daughter Sarah", "my son Mike") */
  knownFamilyNames: string[];
  /** Banks, hospitals, government offices, insurers they have a relationship with */
  knownInstitutions: string[];
  /** Patterns that would be out-of-character (used to flag social engineering) */
  unusualPatterns: string[];
  /** Notes about how this person and their circle communicate */
  communicationNotes: string;
}

function safeJson<T>(text: string): T | null {
  try {
    const cleaned = text.replace(/^```(?:json)?\s*/m, '').replace(/\s*```\s*$/m, '').trim();
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

/**
 * Extract and cache a behavior profile for a user.
 * Requires at least 3 legacy responses with text.
 * Updates legacy_sessions.behavior_profile in place.
 * Fire-and-forget safe — never throws.
 */
export async function extractAndCacheBehaviorProfile(userId: string): Promise<void> {
  if (!env.anthropicApiKey) return;

  try {
    const responsesResult = await query(
      `SELECT r.response_text, q.question_text, q.category
       FROM legacy_responses r
       JOIN legacy_questions q ON q.id = r.question_id
       WHERE r.user_id = $1
         AND r.response_text IS NOT NULL
         AND length(trim(r.response_text)) >= 20
       ORDER BY r.responded_at DESC
       LIMIT 30`,
      [userId]
    );

    const rows = responsesResult.rows;
    if (rows.length < 3) return; // Not enough material

    const excerpts = rows
      .map((r: any) => `[${r.category}] ${r.question_text}\n"${r.response_text}"`)
      .join('\n\n');

    const client = new Anthropic({ apiKey: env.anthropicApiKey });

    const msg = await client.messages.create({
      model: HAIKU,
      max_tokens: 600,
      messages: [
        {
          role: 'user',
          content: `You are analyzing someone's life story answers to extract facts that could help detect fraud or impersonation attempts targeting them.

Here are their answers (up to 30 recent memories):

${excerpts}

Extract factual signals from what they shared. Be conservative — only include things explicitly stated, not inferred.

Reply with JSON only:
{
  "knownFamilyNames": ["first names of family members they explicitly mentioned"],
  "knownInstitutions": ["banks, hospitals, insurance companies, employers they named"],
  "unusualPatterns": [
    "Short phrase describing behavior that would be out of character for this person based on what they shared — max 8, focus on financial/contact behaviors"
  ],
  "communicationNotes": "1–2 sentences about how this person and their family communicate, based only on explicit statements"
}

Rules:
- knownFamilyNames: first names only, max 10, only if explicitly named
- knownInstitutions: actual organization names, max 10
- unusualPatterns: ground each in what they actually said, e.g. "Would not wire money without calling daughter first (mentioned always checking with family for big decisions)"
- If nothing relevant was shared for a field, use an empty array or empty string`,
        },
      ],
    });

    const text = msg.content[0].type === 'text' ? msg.content[0].text : '';
    const parsed = safeJson<Omit<BehaviorProfile, 'extractedAt'>>(text);
    if (!parsed) return;

    const profile: BehaviorProfile = {
      extractedAt: new Date().toISOString(),
      knownFamilyNames: (parsed.knownFamilyNames ?? []).slice(0, 10),
      knownInstitutions: (parsed.knownInstitutions ?? []).slice(0, 10),
      unusualPatterns: (parsed.unusualPatterns ?? []).slice(0, 8),
      communicationNotes: (parsed.communicationNotes ?? '').slice(0, 500),
    };

    await query(
      `UPDATE legacy_sessions SET behavior_profile = $1 WHERE user_id = $2`,
      [JSON.stringify(profile), userId]
    );

    console.log(`[behavior] Extracted profile for user ${userId.slice(0, 8)}... — ${profile.knownFamilyNames.length} names, ${profile.knownInstitutions.length} institutions`);
  } catch (err) {
    console.error('[behavior] Extraction failed:', err);
  }
}

/**
 * Load cached behavior profile for a user. Returns null if not available.
 * Fast — single DB read, no AI call.
 */
export async function loadBehaviorProfile(userId: string): Promise<BehaviorProfile | null> {
  try {
    const result = await query<{ behavior_profile: BehaviorProfile | null }>(
      `SELECT behavior_profile FROM legacy_sessions WHERE user_id = $1`,
      [userId]
    );
    return result.rows[0]?.behavior_profile ?? null;
  } catch {
    return null;
  }
}
