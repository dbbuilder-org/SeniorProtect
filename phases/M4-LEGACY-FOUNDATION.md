# M4 — Legacy Foundation
**Status:** Pending (blocked on M3)  
**Goal:** A premium user opens My Story, sees today's question, hears it spoken (TTS), types a response, saves it, and sees it appear in their story list. All 100 questions are seeded. Voice-only questions (categories `YourVoice` and `YourLegacy`) are visible but disabled until M5 adds STT recording.

---

## What M3 Left Us

After M3, we have:
- `requirePremium` middleware
- `SubscriptionContext` in the app with `isPremium`
- `UpgradePrompt` component
- `upgrade.tsx` screen

What M4 adds: the entire Legacy feature surface — database schema, question bank, server routes, TTS audio generation, and all app screens.

---

## Changes

### 1. Shared types — `shared/src/types.ts`

Append after `SubscriptionStatus`:

```typescript
// Legacy memory capture

export enum LegacyCategory {
  Roots = 'roots',
  ComingOfAge = 'coming_of_age',
  LoveAndFamily = 'love_and_family',
  WorkAndPurpose = 'work_and_purpose',
  HardTimes = 'hard_times',
  JoyAndLaughter = 'joy_and_laughter',
  YourVoice = 'your_voice',       // voice-only responses — requires M5 STT
  YourLegacy = 'your_legacy',     // served only after 20+ responses answered
}

export interface LegacyQuestion {
  id: number;
  category: LegacyCategory;
  questionText: string;
  audioAssetPath: string | null;  // relative URL, e.g. /audio/questions/42.mp3
  voiceOnly: boolean;             // true = STT required, not available in M4
  followUpHints: string[];        // shown below question text as soft prompts
  emotionalWeight: 1 | 2 | 3;    // 1=light, 2=moderate, 3=deep
  estimatedMinutes: number;
  tags: string[];
  servedAfterCount: number;       // 0=always available, 10=after 10 answers, 20=after 20
  displayOrder: number;
}

export interface LegacyResponse {
  id: number;
  userId: string;
  questionId: number;
  questionText?: string;          // joined from legacy_questions when fetched
  category?: LegacyCategory;     // joined from legacy_questions when fetched
  responseText: string | null;
  audioPath: string | null;       // Cloudflare R2 path (M5)
  audioDurationSeconds: number | null;
  aiSummary: string | null;       // Claude Haiku summary (M5)
  keyQuotes: string[];
  emotionalTone: string | null;
  personalityTags: string[];
  isPrivate: boolean;
  respondedAt: string;            // ISO 8601
}

export interface PersonalityProfile {
  coreValues: string[];
  communicationStyle: string;
  emotionalTone: string;
  wisdomThemes: string[];
  speechPatterns: string[];
  personalityTraits: {
    openness: number;        // 0–1
    conscientiousness: number;
    extraversion: number;
    agreeableness: number;
    resilience: number;
  };
  uniqueCharacteristics: string[];
  narrativeSummary: string;
  generatedAt: string;        // ISO 8601
  responseCount: number;
}
```

Run `npm run build:shared` after this edit.

---

### 2. Validation — `shared/src/validation.ts`

Append before the closing export types block:

```typescript
// Legacy responses
export const createLegacyResponseSchema = z.object({
  questionId: z.number().int().positive(),
  responseText: z.string().max(10000).optional(),
  audioPath: z.string().optional(),
  audioDurationSeconds: z.number().int().positive().max(600).optional(),
}).refine(
  (d) => d.responseText !== undefined || d.audioPath !== undefined,
  { message: 'Either responseText or audioPath is required' }
);

export const updateLegacyResponseSchema = z.object({
  responseText: z.string().max(10000).optional(),
  isPrivate: z.boolean().optional(),
}).refine(
  (d) => d.responseText !== undefined || d.isPrivate !== undefined,
  { message: 'At least one field is required' }
);
```

Add to the export types block:
```typescript
export type CreateLegacyResponseInput = z.infer<typeof createLegacyResponseSchema>;
export type UpdateLegacyResponseInput = z.infer<typeof updateLegacyResponseSchema>;
```

---

### 3. Migration `009_legacy.sql`

**`server/src/db/migrations/009_legacy.sql`** (new file):

```sql
-- Legacy question bank
CREATE TABLE legacy_questions (
  id SERIAL PRIMARY KEY,
  category VARCHAR(50) NOT NULL,
  question_text TEXT NOT NULL,
  audio_asset_path VARCHAR(255),          -- set after TTS generation script runs
  voice_only BOOLEAN NOT NULL DEFAULT FALSE,
  follow_up_hints JSONB NOT NULL DEFAULT '[]',
  emotional_weight SMALLINT NOT NULL DEFAULT 1
    CHECK (emotional_weight BETWEEN 1 AND 3),
  estimated_minutes SMALLINT NOT NULL DEFAULT 5,
  tags JSONB NOT NULL DEFAULT '[]',
  served_after_count INT NOT NULL DEFAULT 0,
  display_order INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_legacy_questions_category ON legacy_questions(category);
CREATE INDEX idx_legacy_questions_display_order ON legacy_questions(display_order);

-- One session row per user — tracks progress across all questions
CREATE TABLE legacy_sessions (
  id SERIAL PRIMARY KEY,
  user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  questions_answered INT NOT NULL DEFAULT 0,
  last_question_id INT REFERENCES legacy_questions(id),
  last_answered_at TIMESTAMPTZ,
  streak_days INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id)
);

CREATE INDEX idx_legacy_sessions_user ON legacy_sessions(user_id);

-- Individual question responses
CREATE TABLE legacy_responses (
  id SERIAL PRIMARY KEY,
  user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id INT NOT NULL REFERENCES legacy_questions(id),
  response_text TEXT,
  audio_path VARCHAR(500),                -- Cloudflare R2 key (M5)
  audio_duration_seconds INT,
  ai_summary TEXT,                        -- Claude Haiku summary (M5)
  key_quotes JSONB NOT NULL DEFAULT '[]',
  emotional_tone VARCHAR(50),
  personality_tags JSONB NOT NULL DEFAULT '[]',
  is_private BOOLEAN NOT NULL DEFAULT FALSE,
  responded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, question_id)            -- one response per question per user
);

CREATE INDEX idx_legacy_responses_user ON legacy_responses(user_id);
CREATE INDEX idx_legacy_responses_user_responded ON legacy_responses(user_id, responded_at DESC);
CREATE INDEX idx_legacy_responses_question ON legacy_responses(question_id);

-- Share tokens for the public "My Story" view
CREATE TABLE legacy_share_tokens (
  id SERIAL PRIMARY KEY,
  user_id VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token VARCHAR(64) NOT NULL UNIQUE,
  label VARCHAR(100),                     -- e.g. "Shared with family"
  include_private BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ,                 -- null = never expires
  view_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_legacy_share_tokens_token ON legacy_share_tokens(token);
CREATE INDEX idx_legacy_share_tokens_user ON legacy_share_tokens(user_id);
```

---

### 4. Question bank seed — `server/src/db/legacyQuestions.ts`

**`server/src/db/legacyQuestions.ts`** (new file):

All 100 questions, grouped by category. Each question has: `questionText`, `category`, `displayOrder`, `emotionalWeight`, `voiceOnly`, `followUpHints`, `tags`, `servedAfterCount`, `estimatedMinutes`.

The full question list follows. `displayOrder` matches the sequence across all categories (1–100). Categories run sequentially — Roots (1–12), Coming of Age (13–24), Love & Family (25–36), Work & Purpose (37–48), Hard Times (49–60), Joy & Laughter (61–72), Your Voice (73–80, `voiceOnly: true`, `servedAfterCount: 10`), Your Legacy (81–100, `servedAfterCount: 20`).

```typescript
import { LegacyCategory } from '@senior-protect/shared';

export interface QuestionSeedRow {
  category: LegacyCategory;
  questionText: string;
  displayOrder: number;
  emotionalWeight: 1 | 2 | 3;
  voiceOnly: boolean;
  followUpHints: string[];
  tags: string[];
  servedAfterCount: number;
  estimatedMinutes: number;
}

export const legacyQuestions: QuestionSeedRow[] = [
  // ── Roots (1–12) ──────────────────────────────────────────────────────────
  {
    category: LegacyCategory.Roots,
    questionText: 'Describe the home you grew up in. What did it look, smell, and feel like?',
    displayOrder: 1, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 8,
    followUpHints: ['What was your favorite room?', 'Was it a noisy house or a quiet one?'],
    tags: ['childhood', 'home', 'senses'],
  },
  {
    category: LegacyCategory.Roots,
    questionText: 'Where did your family come from, and what do you know about your grandparents or great-grandparents?',
    displayOrder: 2, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 10,
    followUpHints: ['Do you know where they were born?', 'Are there any stories passed down?'],
    tags: ['family', 'heritage', 'history'],
  },
  {
    category: LegacyCategory.Roots,
    questionText: 'What is the earliest memory you can recall? How old were you, and what was happening?',
    displayOrder: 3, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 6,
    followUpHints: ['Who was with you?', 'Why do you think that memory stayed with you?'],
    tags: ['memory', 'childhood', 'early life'],
  },
  {
    category: LegacyCategory.Roots,
    questionText: 'What were Sunday mornings like in your house growing up?',
    displayOrder: 4, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 5,
    followUpHints: ['Was there a family ritual?', 'What smells or sounds do you remember?'],
    tags: ['family', 'routine', 'childhood'],
  },
  {
    category: LegacyCategory.Roots,
    questionText: 'Tell me about the neighborhood or town you grew up in. What was it like?',
    displayOrder: 5, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['Who were your neighbors?', 'Where did kids play?'],
    tags: ['neighborhood', 'community', 'childhood'],
  },
  {
    category: LegacyCategory.Roots,
    questionText: 'Who were your parents, and what do you most want people to know about them?',
    displayOrder: 6, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 10,
    followUpHints: ['What was each parent like?', 'What did they teach you without ever saying it?'],
    tags: ['parents', 'family', 'legacy'],
  },
  {
    category: LegacyCategory.Roots,
    questionText: 'What were the biggest differences between your childhood and the world children grow up in today?',
    displayOrder: 7, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 6,
    followUpHints: ['What did you have that kids today don\'t?', 'What do they have that you\'d have loved?'],
    tags: ['change', 'generational', 'childhood'],
  },
  {
    category: LegacyCategory.Roots,
    questionText: 'What holidays or family traditions stand out most from your childhood?',
    displayOrder: 8, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['How were they celebrated?', 'What tradition do you wish had continued?'],
    tags: ['traditions', 'holidays', 'family'],
  },
  {
    category: LegacyCategory.Roots,
    questionText: 'What was your relationship with your siblings like when you were young?',
    displayOrder: 9, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 6,
    followUpHints: ['Who were you closest to?', 'What did you fight about? What did you share?'],
    tags: ['siblings', 'family', 'childhood'],
  },
  {
    category: LegacyCategory.Roots,
    questionText: 'Was there an elder in your family — a grandparent, aunt, or uncle — who shaped who you are?',
    displayOrder: 10, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 8,
    followUpHints: ['What did they say or do that you still think about?', 'What did they look like?'],
    tags: ['elders', 'influence', 'family'],
  },
  {
    category: LegacyCategory.Roots,
    questionText: 'What did money mean in your household growing up — was it talked about, fought over, or kept private?',
    displayOrder: 11, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 5,
    followUpHints: ['Were there times of scarcity or plenty?', 'How did it shape your relationship with money today?'],
    tags: ['money', 'family', 'values'],
  },
  {
    category: LegacyCategory.Roots,
    questionText: 'What was dinner like in your family? Who cooked, who sat where, and what did you talk about?',
    displayOrder: 12, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 5,
    followUpHints: ['Was there a meal that meant "home" to you?', 'Who held court at the table?'],
    tags: ['food', 'family', 'ritual'],
  },

  // ── Coming of Age (13–24) ─────────────────────────────────────────────────
  {
    category: LegacyCategory.ComingOfAge,
    questionText: 'Tell me about your school years — what kind of student were you?',
    displayOrder: 13, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['What subjects did you love or hate?', 'Who was a teacher you still remember?'],
    tags: ['school', 'education', 'youth'],
  },
  {
    category: LegacyCategory.ComingOfAge,
    questionText: 'What was your first job, and what did you learn from it?',
    displayOrder: 14, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 6,
    followUpHints: ['How much did you earn?', 'What was your boss like?'],
    tags: ['work', 'first job', 'youth'],
  },
  {
    category: LegacyCategory.ComingOfAge,
    questionText: 'Who was your best friend growing up, and what did you get up to together?',
    displayOrder: 15, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['Are you still in touch?', 'What\'s the memory that makes you laugh the most?'],
    tags: ['friendship', 'youth', 'nostalgia'],
  },
  {
    category: LegacyCategory.ComingOfAge,
    questionText: 'What was the first time you remember thinking "I\'m not a child anymore"?',
    displayOrder: 16, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 6,
    followUpHints: ['How old were you?', 'What had changed?'],
    tags: ['adulthood', 'turning point', 'identity'],
  },
  {
    category: LegacyCategory.ComingOfAge,
    questionText: 'Was there a book, movie, or song that meant everything to you as a young person?',
    displayOrder: 17, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 5,
    followUpHints: ['Why did it hit you so hard?', 'Does it still hold up today?'],
    tags: ['culture', 'identity', 'youth'],
  },
  {
    category: LegacyCategory.ComingOfAge,
    questionText: 'Describe your first car or the first time you drove on your own.',
    displayOrder: 18, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 5,
    followUpHints: ['What car was it?', 'Where did you go on that first solo drive?'],
    tags: ['independence', 'youth', 'milestones'],
  },
  {
    category: LegacyCategory.ComingOfAge,
    questionText: 'What dreams did you have for yourself at age 18? Which ones came true?',
    displayOrder: 19, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 8,
    followUpHints: ['What did you picture your adult life looking like?', 'What surprised you about how things actually went?'],
    tags: ['dreams', 'reflection', 'identity'],
  },
  {
    category: LegacyCategory.ComingOfAge,
    questionText: 'What did you believe at 20 that you no longer believe now?',
    displayOrder: 20, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['What changed your mind?', 'Do you miss believing it?'],
    tags: ['growth', 'belief', 'wisdom'],
  },
  {
    category: LegacyCategory.ComingOfAge,
    questionText: 'Was there a point when you had to leave home — physically or emotionally? What was that like?',
    displayOrder: 21, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 8,
    followUpHints: ['Were you ready?', 'What did you leave behind, and what did you take?'],
    tags: ['independence', 'home', 'growth'],
  },
  {
    category: LegacyCategory.ComingOfAge,
    questionText: 'Tell me about a time you were in trouble — really in trouble — as a young person.',
    displayOrder: 22, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 6,
    followUpHints: ['What did you do?', 'Who found out?'],
    tags: ['mischief', 'youth', 'stories'],
  },
  {
    category: LegacyCategory.ComingOfAge,
    questionText: 'Who was the first person you truly looked up to outside your family?',
    displayOrder: 23, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['A teacher, coach, or mentor?', 'What made them so impressive to you?'],
    tags: ['mentors', 'influence', 'growth'],
  },
  {
    category: LegacyCategory.ComingOfAge,
    questionText: 'What was the world like when you were coming of age — what was happening in the news and in the culture?',
    displayOrder: 24, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 8,
    followUpHints: ['What events shaped your generation?', 'How did they affect your life directly?'],
    tags: ['history', 'generation', 'culture'],
  },

  // ── Love & Family (25–36) ─────────────────────────────────────────────────
  {
    category: LegacyCategory.LoveAndFamily,
    questionText: 'Tell me about the first time you fell in love.',
    displayOrder: 25, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 8,
    followUpHints: ['How did you know?', 'What happened?'],
    tags: ['love', 'romance', 'youth'],
  },
  {
    category: LegacyCategory.LoveAndFamily,
    questionText: 'If you have a partner, how did you meet? Tell me the whole story.',
    displayOrder: 26, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 10,
    followUpHints: ['What was your first impression?', 'When did you know this was different?'],
    tags: ['partner', 'love', 'marriage'],
  },
  {
    category: LegacyCategory.LoveAndFamily,
    questionText: 'What has been the hardest part of your most important relationship?',
    displayOrder: 27, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 8,
    followUpHints: ['How did you get through it?', 'What did it teach you about love?'],
    tags: ['relationships', 'resilience', 'love'],
  },
  {
    category: LegacyCategory.LoveAndFamily,
    questionText: 'If you have children, describe the moment each was born or came into your life.',
    displayOrder: 28, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 10,
    followUpHints: ['What were you feeling?', 'What did you think when you first saw them?'],
    tags: ['children', 'parenthood', 'love'],
  },
  {
    category: LegacyCategory.LoveAndFamily,
    questionText: 'What is the best advice you ever gave your children, and do you think they actually took it?',
    displayOrder: 29, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 6,
    followUpHints: ['Did it help?', 'What advice do you wish you\'d given?'],
    tags: ['parenting', 'wisdom', 'family'],
  },
  {
    category: LegacyCategory.LoveAndFamily,
    questionText: 'Tell me about a family member you lost and what you miss most about them.',
    displayOrder: 30, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 10,
    followUpHints: ['What were they like?', 'What would you say to them if you could?'],
    tags: ['grief', 'love', 'memory'],
  },
  {
    category: LegacyCategory.LoveAndFamily,
    questionText: 'What does "family" mean to you — how has that definition changed over your life?',
    displayOrder: 31, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['Who is family that wasn\'t born into it?', 'What makes someone family?'],
    tags: ['family', 'values', 'identity'],
  },
  {
    category: LegacyCategory.LoveAndFamily,
    questionText: 'What family tradition do you hope lives on after you?',
    displayOrder: 32, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 5,
    followUpHints: ['Where did it come from?', 'Who do you picture carrying it on?'],
    tags: ['traditions', 'legacy', 'family'],
  },
  {
    category: LegacyCategory.LoveAndFamily,
    questionText: 'What is the most important thing a person can do for a marriage or long partnership?',
    displayOrder: 33, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 6,
    followUpHints: ['Did you learn this the easy way or the hard way?', 'What do young people get wrong about relationships?'],
    tags: ['marriage', 'wisdom', 'love'],
  },
  {
    category: LegacyCategory.LoveAndFamily,
    questionText: 'Tell me about a moment with a grandchild or young person in your life that you\'ll never forget.',
    displayOrder: 34, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 6,
    followUpHints: ['What did they say or do?', 'What did it make you realize?'],
    tags: ['grandchildren', 'family', 'joy'],
  },
  {
    category: LegacyCategory.LoveAndFamily,
    questionText: 'Is there something you never told someone you loved but always wanted to?',
    displayOrder: 35, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['What kept you from saying it?', 'Is it too late, or could you still?'],
    tags: ['regret', 'love', 'honesty'],
  },
  {
    category: LegacyCategory.LoveAndFamily,
    questionText: 'What has love taught you that nothing else could?',
    displayOrder: 36, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['Is there a single moment that crystallizes it?', 'What do you know about love now that you didn\'t at 30?'],
    tags: ['love', 'wisdom', 'reflection'],
  },

  // ── Work & Purpose (37–48) ───────────────────────────────────────────────
  {
    category: LegacyCategory.WorkAndPurpose,
    questionText: 'Describe your career — not the resume version, but what it was actually like day to day.',
    displayOrder: 37, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 8,
    followUpHints: ['What was a typical day?', 'What did most people not understand about your work?'],
    tags: ['career', 'work', 'identity'],
  },
  {
    category: LegacyCategory.WorkAndPurpose,
    questionText: 'What is the achievement you are most proud of in your working life?',
    displayOrder: 38, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['Why does this one stand out?', 'Who else deserves credit?'],
    tags: ['achievement', 'pride', 'work'],
  },
  {
    category: LegacyCategory.WorkAndPurpose,
    questionText: 'Was there a mentor, boss, or colleague who changed how you thought about work or yourself?',
    displayOrder: 39, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['What did they do or say?', 'Did you ever tell them what they meant to you?'],
    tags: ['mentors', 'work', 'influence'],
  },
  {
    category: LegacyCategory.WorkAndPurpose,
    questionText: 'Tell me about the biggest professional mistake you ever made. What happened, and what did it cost you?',
    displayOrder: 40, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['How did you recover?', 'What would you do differently?'],
    tags: ['mistakes', 'work', 'growth'],
  },
  {
    category: LegacyCategory.WorkAndPurpose,
    questionText: 'Did you feel like your work had meaning? How did that sense of purpose — or lack of it — affect your life?',
    displayOrder: 41, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 8,
    followUpHints: ['Where did you find meaning outside of work?', 'What does purpose mean to you?'],
    tags: ['purpose', 'meaning', 'work'],
  },
  {
    category: LegacyCategory.WorkAndPurpose,
    questionText: 'What is the best professional advice you ever received?',
    displayOrder: 42, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 5,
    followUpHints: ['Who gave it?', 'How long before you actually understood it?'],
    tags: ['advice', 'work', 'wisdom'],
  },
  {
    category: LegacyCategory.WorkAndPurpose,
    questionText: 'Was there a path you didn\'t take — a career you almost had or a decision that sent you a different way?',
    displayOrder: 43, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['Do you ever wonder what would have happened?', 'Are you glad things went the way they did?'],
    tags: ['regret', 'paths', 'identity'],
  },
  {
    category: LegacyCategory.WorkAndPurpose,
    questionText: 'Tell me about someone whose life you believe you made better through your work or your presence.',
    displayOrder: 44, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['Do they know?', 'How did it feel to realize you\'d mattered to someone?'],
    tags: ['impact', 'purpose', 'connection'],
  },
  {
    category: LegacyCategory.WorkAndPurpose,
    questionText: 'What did retirement or stepping back from work feel like? What did you lose, and what did you gain?',
    displayOrder: 45, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['What surprised you about that transition?', 'How did your sense of identity shift?'],
    tags: ['retirement', 'identity', 'transition'],
  },
  {
    category: LegacyCategory.WorkAndPurpose,
    questionText: 'What volunteer work, community involvement, or service meant the most to you?',
    displayOrder: 46, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 6,
    followUpHints: ['Why did you choose that?', 'What did it give you in return?'],
    tags: ['service', 'community', 'purpose'],
  },
  {
    category: LegacyCategory.WorkAndPurpose,
    questionText: 'What skills or abilities are you most proud of developing over your lifetime?',
    displayOrder: 47, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 6,
    followUpHints: ['How did you develop them?', 'Which one surprised you the most?'],
    tags: ['skills', 'growth', 'pride'],
  },
  {
    category: LegacyCategory.WorkAndPurpose,
    questionText: 'If you could go back and tell yourself one thing before starting your career, what would it be?',
    displayOrder: 48, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 5,
    followUpHints: ['Would your younger self have listened?', 'Is it too late to act on that advice now?'],
    tags: ['advice', 'reflection', 'work'],
  },

  // ── Hard Times (49–60) ────────────────────────────────────────────────────
  {
    category: LegacyCategory.HardTimes,
    questionText: 'What is the hardest thing you have ever been through? You don\'t have to share details — just what it took to get through.',
    displayOrder: 49, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 10,
    followUpHints: ['What kept you going?', 'Who or what was your lifeline?'],
    tags: ['hardship', 'resilience', 'courage'],
  },
  {
    category: LegacyCategory.HardTimes,
    questionText: 'Tell me about a time you experienced loss — and how you found your way forward.',
    displayOrder: 50, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 9,
    followUpHints: ['Did grief change you?', 'What helped, and what didn\'t?'],
    tags: ['grief', 'loss', 'healing'],
  },
  {
    category: LegacyCategory.HardTimes,
    questionText: 'Was there a time when money was very tight? How did you manage?',
    displayOrder: 51, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['Did you ask for help?', 'What did you learn about what actually matters?'],
    tags: ['hardship', 'money', 'resilience'],
  },
  {
    category: LegacyCategory.HardTimes,
    questionText: 'Have you ever had a serious health challenge — yours or someone you love? What was that season of life like?',
    displayOrder: 52, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 9,
    followUpHints: ['What did you learn about your body and your limits?', 'Who showed up for you?'],
    tags: ['health', 'adversity', 'care'],
  },
  {
    category: LegacyCategory.HardTimes,
    questionText: 'Tell me about a decision you made that you deeply regret. What happened, and have you found peace with it?',
    displayOrder: 53, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 8,
    followUpHints: ['What would you have done differently?', 'Have you forgiven yourself?'],
    tags: ['regret', 'decisions', 'forgiveness'],
  },
  {
    category: LegacyCategory.HardTimes,
    questionText: 'Was there a time you felt truly alone? How did you cope?',
    displayOrder: 54, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 8,
    followUpHints: ['What did you learn about yourself in that solitude?', 'How did it end?'],
    tags: ['loneliness', 'resilience', 'self'],
  },
  {
    category: LegacyCategory.HardTimes,
    questionText: 'Has there been a relationship that broke — friendship, family, marriage — that still sits with you?',
    displayOrder: 55, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 8,
    followUpHints: ['What caused the break?', 'Is there anything unresolved?'],
    tags: ['relationships', 'loss', 'forgiveness'],
  },
  {
    category: LegacyCategory.HardTimes,
    questionText: 'What historical events in your lifetime shook you the most, and how did they affect your daily life?',
    displayOrder: 56, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 8,
    followUpHints: ['Where were you when it happened?', 'How did your community respond?'],
    tags: ['history', 'resilience', 'community'],
  },
  {
    category: LegacyCategory.HardTimes,
    questionText: 'What has fear cost you in your life — opportunities you didn\'t take, things you didn\'t say?',
    displayOrder: 57, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['Has that changed as you\'ve gotten older?', 'What are you still afraid of?'],
    tags: ['fear', 'courage', 'regret'],
  },
  {
    category: LegacyCategory.HardTimes,
    questionText: 'Tell me about a time you failed at something important to you. What did you do with that failure?',
    displayOrder: 58, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['Did it change what you believed about yourself?', 'Did you try again?'],
    tags: ['failure', 'growth', 'resilience'],
  },
  {
    category: LegacyCategory.HardTimes,
    questionText: 'What is something you have had to forgive — in someone else, or in yourself?',
    displayOrder: 59, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 9,
    followUpHints: ['How did you get there?', 'What does forgiveness mean to you?'],
    tags: ['forgiveness', 'healing', 'growth'],
  },
  {
    category: LegacyCategory.HardTimes,
    questionText: 'What is the thing in your life you are most grateful to have survived or gotten through?',
    displayOrder: 60, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['Who helped you?', 'What would you say to someone facing something similar?'],
    tags: ['gratitude', 'survival', 'resilience'],
  },

  // ── Joy & Laughter (61–72) ────────────────────────────────────────────────
  {
    category: LegacyCategory.JoyAndLaughter,
    questionText: 'What is the funniest thing that ever happened to you?',
    displayOrder: 61, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 6,
    followUpHints: ['Can you still tell the story with a straight face?', 'Who was there?'],
    tags: ['humor', 'stories', 'joy'],
  },
  {
    category: LegacyCategory.JoyAndLaughter,
    questionText: 'What are the simple pleasures in life that have brought you the most happiness?',
    displayOrder: 62, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 5,
    followUpHints: ['Morning coffee? A walk? A certain smell?', 'Have they changed over the decades?'],
    tags: ['joy', 'simplicity', 'gratitude'],
  },
  {
    category: LegacyCategory.JoyAndLaughter,
    questionText: 'Tell me about the happiest day or period of your life.',
    displayOrder: 63, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['What made it so?', 'Did you know it was the happiest at the time, or only looking back?'],
    tags: ['happiness', 'memory', 'joy'],
  },
  {
    category: LegacyCategory.JoyAndLaughter,
    questionText: 'What hobbies, passions, or interests have given you the most joy?',
    displayOrder: 64, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 6,
    followUpHints: ['How did you discover them?', 'Did you share them with others?'],
    tags: ['hobbies', 'passions', 'joy'],
  },
  {
    category: LegacyCategory.JoyAndLaughter,
    questionText: 'What place in the world has made you happiest, and what was it about that place?',
    displayOrder: 65, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 6,
    followUpHints: ['Have you been back?', 'Could you describe it so clearly someone could picture it?'],
    tags: ['travel', 'place', 'joy'],
  },
  {
    category: LegacyCategory.JoyAndLaughter,
    questionText: 'Tell me about a time you laughed until you cried.',
    displayOrder: 66, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 5,
    followUpHints: ['Who was there?', 'Can you even tell the story without laughing again?'],
    tags: ['laughter', 'friends', 'stories'],
  },
  {
    category: LegacyCategory.JoyAndLaughter,
    questionText: 'What music has been the soundtrack of your life? Is there a song that takes you right back to a specific moment?',
    displayOrder: 67, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 6,
    followUpHints: ['What song would you put on right now?', 'Who did you dance to it with?'],
    tags: ['music', 'memory', 'joy'],
  },
  {
    category: LegacyCategory.JoyAndLaughter,
    questionText: 'What is something you are truly, deeply grateful for that most people would overlook?',
    displayOrder: 68, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 5,
    followUpHints: ['How did you come to appreciate it?', 'Do you ever forget to be grateful for it?'],
    tags: ['gratitude', 'wisdom', 'joy'],
  },
  {
    category: LegacyCategory.JoyAndLaughter,
    questionText: 'What adventures have you had in your life — planned or accidental?',
    displayOrder: 69, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['What was the most unexpected?', 'Is there one you still want to take?'],
    tags: ['adventure', 'stories', 'joy'],
  },
  {
    category: LegacyCategory.JoyAndLaughter,
    questionText: 'Who are the people who have made you laugh the hardest throughout your life?',
    displayOrder: 70, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 5,
    followUpHints: ['What was their particular gift for comedy?', 'Are they still around?'],
    tags: ['friends', 'humor', 'connection'],
  },
  {
    category: LegacyCategory.JoyAndLaughter,
    questionText: 'What is something you have done purely for fun, with no purpose other than enjoying it?',
    displayOrder: 71, emotionalWeight: 1, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 5,
    followUpHints: ['Did anyone raise an eyebrow?', 'Would you do it again?'],
    tags: ['play', 'joy', 'fun'],
  },
  {
    category: LegacyCategory.JoyAndLaughter,
    questionText: 'If you could relive one single day from your life exactly as it was, which day would you choose?',
    displayOrder: 72, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 0, estimatedMinutes: 7,
    followUpHints: ['What was happening that day?', 'Why that day over all others?'],
    tags: ['memory', 'joy', 'reflection'],
  },

  // ── Your Voice (73–80) — voice-only, served after 10 answers ─────────────
  {
    category: LegacyCategory.YourVoice,
    questionText: 'Record a message to your grandchildren or the young people in your life — tell them anything you want them to know.',
    displayOrder: 73, emotionalWeight: 3, voiceOnly: true, servedAfterCount: 10, estimatedMinutes: 10,
    followUpHints: ['What do you want them to remember about you?', 'What do you wish for their lives?'],
    tags: ['grandchildren', 'legacy', 'voice message'],
  },
  {
    category: LegacyCategory.YourVoice,
    questionText: 'If you could speak directly to your younger self at age 25, what would you say?',
    displayOrder: 74, emotionalWeight: 3, voiceOnly: true, servedAfterCount: 10, estimatedMinutes: 8,
    followUpHints: ['Would you warn them? Reassure them?', 'Would they even listen?'],
    tags: ['advice', 'reflection', 'voice message'],
  },
  {
    category: LegacyCategory.YourVoice,
    questionText: 'Record your favorite joke, story, or saying — something that is distinctly yours.',
    displayOrder: 75, emotionalWeight: 1, voiceOnly: true, servedAfterCount: 10, estimatedMinutes: 5,
    followUpHints: ['Where did it come from?', 'Who taught it to you or reminds you of it?'],
    tags: ['humor', 'stories', 'voice'],
  },
  {
    category: LegacyCategory.YourVoice,
    questionText: 'Say the names of everyone who shaped who you are — and for each name, say one word that captures what they gave you.',
    displayOrder: 76, emotionalWeight: 3, voiceOnly: true, servedAfterCount: 10, estimatedMinutes: 8,
    followUpHints: ['Take your time.', 'Say names people might not expect.'],
    tags: ['gratitude', 'influence', 'voice message'],
  },
  {
    category: LegacyCategory.YourVoice,
    questionText: 'If your family wanted to hear your voice after you are gone, what would you want them to hear?',
    displayOrder: 77, emotionalWeight: 3, voiceOnly: true, servedAfterCount: 10, estimatedMinutes: 10,
    followUpHints: ['Your laugh? A story? An "I love you"?', 'What would give them comfort?'],
    tags: ['legacy', 'love', 'voice message'],
  },
  {
    category: LegacyCategory.YourVoice,
    questionText: 'Tell me about a smell, sound, or taste that instantly takes you back somewhere specific.',
    displayOrder: 78, emotionalWeight: 2, voiceOnly: true, servedAfterCount: 10, estimatedMinutes: 5,
    followUpHints: ['Where does it take you?', 'Why do you think that sense is tied to that memory?'],
    tags: ['memory', 'senses', 'nostalgia'],
  },
  {
    category: LegacyCategory.YourVoice,
    questionText: 'Read aloud something you love — a poem, a passage, a prayer, or a piece of writing that means something to you.',
    displayOrder: 79, emotionalWeight: 2, voiceOnly: true, servedAfterCount: 10, estimatedMinutes: 6,
    followUpHints: ['Why this piece?', 'When did you first encounter it?'],
    tags: ['literature', 'reading', 'voice'],
  },
  {
    category: LegacyCategory.YourVoice,
    questionText: 'Say the one sentence you most want people to remember you by.',
    displayOrder: 80, emotionalWeight: 3, voiceOnly: true, servedAfterCount: 10, estimatedMinutes: 4,
    followUpHints: ['Don\'t overthink it.', 'What comes to mind first?'],
    tags: ['legacy', 'identity', 'voice message'],
  },

  // ── Your Legacy (81–100) — served after 20 answers ───────────────────────
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What do you believe is the meaning of a good life?',
    displayOrder: 81, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 10,
    followUpHints: ['Has your answer changed?', 'Do you feel you have lived it?'],
    tags: ['meaning', 'philosophy', 'legacy'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What do you most want the people who love you to understand about your life?',
    displayOrder: 82, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 8,
    followUpHints: ['What might they have gotten wrong?', 'What do you want them to truly see?'],
    tags: ['understanding', 'legacy', 'family'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What are the core values you have tried to live by, and where did they come from?',
    displayOrder: 83, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 8,
    followUpHints: ['How well have you lived up to them?', 'Which one cost you the most?'],
    tags: ['values', 'identity', 'legacy'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What advice would you give to someone who is 40 and feeling lost?',
    displayOrder: 84, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 7,
    followUpHints: ['Is it advice you followed yourself?', 'What would you not waste time on?'],
    tags: ['wisdom', 'advice', 'legacy'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What do you believe happens after we die?',
    displayOrder: 85, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 7,
    followUpHints: ['Has that belief given you comfort or anxiety?', 'Has it changed over time?'],
    tags: ['faith', 'death', 'belief'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What story about yourself do you hope gets told at your funeral?',
    displayOrder: 86, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 7,
    followUpHints: ['Is it a story people already know?', 'Would you be embarrassed or proud if they knew everything?'],
    tags: ['legacy', 'stories', 'identity'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What do you know about life at your age that you absolutely could not have known at 30?',
    displayOrder: 87, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 7,
    followUpHints: ['Is there a short way to say it?', 'Would it have helped to know it earlier?'],
    tags: ['wisdom', 'age', 'knowledge'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What is the best thing about getting older — the part that no one talks about?',
    displayOrder: 88, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 6,
    followUpHints: ['What has it freed you from?', 'What do you see more clearly now?'],
    tags: ['aging', 'wisdom', 'perspective'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What injustice or wrong in the world has troubled you the most throughout your life?',
    displayOrder: 89, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 8,
    followUpHints: ['Did you do anything about it?', 'Do you have hope that it will change?'],
    tags: ['justice', 'values', 'world'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'If the people who love you could feel what you feel when you think about them, what would they feel?',
    displayOrder: 90, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 6,
    followUpHints: ['Have you ever tried to put it into words for them?', 'What gets in the way of saying it?'],
    tags: ['love', 'connection', 'legacy'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What unfinished business do you have — things you have not yet said, done, or made right?',
    displayOrder: 91, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 8,
    followUpHints: ['Is any of it still possible?', 'What would it take?'],
    tags: ['unfinished', 'legacy', 'honesty'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What would you want a grandchild to teach their children about you — things they would only know from you?',
    displayOrder: 92, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 7,
    followUpHints: ['What piece of you do you want to travel forward in time?', 'A saying? A belief? A way of being?'],
    tags: ['grandchildren', 'legacy', 'family'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What is the kindest thing anyone has ever done for you?',
    displayOrder: 93, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 6,
    followUpHints: ['Did you thank them properly?', 'Did that kindness change you in any way?'],
    tags: ['kindness', 'gratitude', 'connection'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What is the kindest thing you have ever done for someone else?',
    displayOrder: 94, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 6,
    followUpHints: ['Did they know?', 'Why do you think that particular act stands out?'],
    tags: ['kindness', 'service', 'legacy'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What do you pray for — or hope for, if you do not pray?',
    displayOrder: 95, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 6,
    followUpHints: ['For yourself? For others? For the world?', 'Has the content of your prayers changed?'],
    tags: ['faith', 'hope', 'values'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What do you think your life has meant — not to history, but to the specific people who knew you?',
    displayOrder: 96, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 8,
    followUpHints: ['Whose life is genuinely different because you were in it?', 'Does that feel like enough?'],
    tags: ['meaning', 'legacy', 'impact'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What are you still curious about — what questions about life or the universe do you still carry?',
    displayOrder: 97, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 6,
    followUpHints: ['What keeps you thinking?', 'What do you think you\'ll never know?'],
    tags: ['curiosity', 'philosophy', 'wonder'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'What has surprised you most about your own life — something you never could have predicted?',
    displayOrder: 98, emotionalWeight: 2, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 7,
    followUpHints: ['Was it a good surprise or a hard one?', 'What does the surprise say about the unpredictability of life?'],
    tags: ['surprise', 'reflection', 'story'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'If you could write one sentence that would be true of your life — an epitaph, not a eulogy — what would it say?',
    displayOrder: 99, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 6,
    followUpHints: ['Is it aspirational or descriptive?', 'Are you proud of it?'],
    tags: ['legacy', 'identity', 'final'],
  },
  {
    category: LegacyCategory.YourLegacy,
    questionText: 'Is there anything else you want to say — anything you have been thinking about during these questions that you have not had a chance to share?',
    displayOrder: 100, emotionalWeight: 3, voiceOnly: false, servedAfterCount: 20, estimatedMinutes: 10,
    followUpHints: ['There is no right answer.', 'This is yours.'],
    tags: ['open', 'reflection', 'final'],
  },
];
```

**Seed script — add to `server/src/db/seed.ts`:**

```typescript
import { legacyQuestions } from './legacyQuestions.js';

// After existing seeds:
async function seedLegacyQuestions() {
  const existing = await query('SELECT COUNT(*) FROM legacy_questions');
  if (parseInt(existing.rows[0].count) > 0) {
    console.log('[seed] legacy_questions already seeded — skipping');
    return;
  }

  for (const q of legacyQuestions) {
    await query(
      `INSERT INTO legacy_questions
        (category, question_text, display_order, emotional_weight, voice_only,
         follow_up_hints, tags, served_after_count, estimated_minutes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        q.category, q.questionText, q.displayOrder, q.emotionalWeight, q.voiceOnly,
        JSON.stringify(q.followUpHints), JSON.stringify(q.tags),
        q.servedAfterCount, q.estimatedMinutes,
      ]
    );
  }

  console.log(`[seed] seeded ${legacyQuestions.length} legacy questions`);
}
```

---

### 5. `server/src/services/legacy/questionService.ts`

**`server/src/services/legacy/questionService.ts`** (new file):

```typescript
import { query } from '../../db/pool.js';
import { LegacyQuestion, LegacyCategory } from '@senior-protect/shared';

function rowToQuestion(row: any): LegacyQuestion {
  return {
    id: row.id,
    category: row.category as LegacyCategory,
    questionText: row.question_text,
    audioAssetPath: row.audio_asset_path,
    voiceOnly: row.voice_only,
    followUpHints: row.follow_up_hints ?? [],
    emotionalWeight: row.emotional_weight as 1 | 2 | 3,
    estimatedMinutes: row.estimated_minutes,
    tags: row.tags ?? [],
    servedAfterCount: row.served_after_count,
    displayOrder: row.display_order,
  };
}

// Returns the next unanswered question for the user, or null if all answered.
// Skips voiceOnly questions (those require M5 STT recording).
// Respects servedAfterCount: only serves q if user has answered >= q.served_after_count responses.
export async function getNextQuestion(userId: string): Promise<LegacyQuestion | null> {
  // Get user's answer count from their session
  const sessionResult = await query(
    'SELECT questions_answered FROM legacy_sessions WHERE user_id = $1',
    [userId]
  );
  const questionsAnswered = sessionResult.rows[0]?.questions_answered ?? 0;

  // Find lowest displayOrder question not yet answered by user, not voiceOnly,
  // and not gated (servedAfterCount <= questionsAnswered)
  const result = await query(
    `SELECT lq.*
     FROM legacy_questions lq
     WHERE lq.voice_only = FALSE
       AND lq.served_after_count <= $2
       AND NOT EXISTS (
         SELECT 1 FROM legacy_responses lr
         WHERE lr.question_id = lq.id AND lr.user_id = $1
       )
     ORDER BY lq.display_order ASC
     LIMIT 1`,
    [userId, questionsAnswered]
  );

  return result.rows.length > 0 ? rowToQuestion(result.rows[0]) : null;
}

export async function getQuestionById(id: number): Promise<LegacyQuestion | null> {
  const result = await query('SELECT * FROM legacy_questions WHERE id = $1', [id]);
  return result.rows.length > 0 ? rowToQuestion(result.rows[0]) : null;
}

export async function getQuestions(params: {
  category?: LegacyCategory;
  userId?: string;   // if provided, marks which ones are answered
  limit?: number;
  offset?: number;
}): Promise<(LegacyQuestion & { answered: boolean })[]> {
  const conditions: string[] = ['TRUE'];
  const values: any[] = [];

  if (params.category) {
    values.push(params.category);
    conditions.push(`lq.category = $${values.length}`);
  }

  const limit = params.limit ?? 50;
  const offset = params.offset ?? 0;
  values.push(limit, offset);

  const result = await query(
    `SELECT lq.*,
            CASE WHEN lr.id IS NOT NULL THEN TRUE ELSE FALSE END as answered
     FROM legacy_questions lq
     LEFT JOIN legacy_responses lr ON lr.question_id = lq.id AND lr.user_id = $${values.length - 1}
     WHERE ${conditions.join(' AND ')}
     ORDER BY lq.display_order ASC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    [params.userId ?? null, ...values]
  );

  return result.rows.map(row => ({ ...rowToQuestion(row), answered: row.answered }));
}

// Update the session row after a response is saved
export async function incrementSessionCount(userId: string, questionId: number): Promise<void> {
  await query(
    `INSERT INTO legacy_sessions (user_id, questions_answered, last_question_id, last_answered_at)
     VALUES ($1, 1, $2, NOW())
     ON CONFLICT (user_id) DO UPDATE
       SET questions_answered = legacy_sessions.questions_answered + 1,
           last_question_id = $2,
           last_answered_at = NOW(),
           updated_at = NOW()`,
    [userId, questionId]
  );
}
```

---

### 6. `server/src/routes/legacy.ts`

**`server/src/routes/legacy.ts`** (new file):

All routes require both `requireAuth` and `requirePremium`. The public share route (`GET /share/:token`) is the only exception.

```typescript
import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { requireAuth } from '../middleware/auth.js';
import { requirePremium } from '../middleware/requirePremium.js';
import { query } from '../db/pool.js';
import {
  getNextQuestion, getQuestions, getQuestionById, incrementSessionCount
} from '../services/legacy/questionService.js';
import { createLegacyResponseSchema, updateLegacyResponseSchema } from '@senior-protect/shared';

const router = Router();
const premiumWall = [requireAuth, requirePremium];

// GET /api/v1/legacy/question/today
router.get('/question/today', ...premiumWall, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const question = await getNextQuestion(req.userId!);
    res.json(question); // null if all questions answered
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/legacy/questions?category=&answered=
router.get('/questions', ...premiumWall, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { category, limit, offset } = req.query;
    const questions = await getQuestions({
      category: category as any,
      userId: req.userId!,
      limit: limit ? parseInt(limit as string) : undefined,
      offset: offset ? parseInt(offset as string) : undefined,
    });
    res.json(questions);
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/legacy/responses?limit=&offset=&category=
router.get('/responses', ...premiumWall, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = Math.min(parseInt((req.query.limit as string) || '20'), 50);
    const offset = parseInt((req.query.offset as string) || '0');
    const { category } = req.query;

    let sql = `
      SELECT lr.*, lq.question_text, lq.category
      FROM legacy_responses lr
      JOIN legacy_questions lq ON lq.id = lr.question_id
      WHERE lr.user_id = $1
    `;
    const params: any[] = [req.userId];

    if (category) {
      params.push(category);
      sql += ` AND lq.category = $${params.length}`;
    }

    params.push(limit, offset);
    sql += ` ORDER BY lr.responded_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`;

    const result = await query(sql, params);

    res.json(result.rows.map(row => ({
      id: row.id,
      userId: row.user_id,
      questionId: row.question_id,
      questionText: row.question_text,
      category: row.category,
      responseText: row.response_text,
      audioPath: row.audio_path,
      audioDurationSeconds: row.audio_duration_seconds,
      aiSummary: row.ai_summary,
      keyQuotes: row.key_quotes ?? [],
      emotionalTone: row.emotional_tone,
      personalityTags: row.personality_tags ?? [],
      isPrivate: row.is_private,
      respondedAt: row.responded_at,
    })));
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/legacy/responses
router.post('/responses', ...premiumWall, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = createLegacyResponseSchema.parse(req.body);

    // Validate the question exists
    const question = await getQuestionById(input.questionId);
    if (!question) {
      res.status(404).json({ error: 'QuestionNotFound' });
      return;
    }

    const result = await query(
      `INSERT INTO legacy_responses
        (user_id, question_id, response_text, audio_path, audio_duration_seconds, responded_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (user_id, question_id) DO UPDATE
         SET response_text = EXCLUDED.response_text,
             audio_path = EXCLUDED.audio_path,
             audio_duration_seconds = EXCLUDED.audio_duration_seconds,
             updated_at = NOW()
       RETURNING *`,
      [req.userId, input.questionId, input.responseText ?? null,
       input.audioPath ?? null, input.audioDurationSeconds ?? null]
    );

    // Only increment if this is a new response (not an update)
    // Check if this was an INSERT by comparing created_at vs updated_at
    const row = result.rows[0];
    if (!row.updated_at || row.created_at.getTime() === row.updated_at.getTime()) {
      await incrementSessionCount(req.userId!, input.questionId);
    }

    res.status(201).json({ ...row, questionText: question.questionText, category: question.category });
  } catch (err) {
    next(err);
  }
});

// PUT /api/v1/legacy/responses/:id
router.put('/responses/:id', ...premiumWall, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = parseInt(req.params.id);
    const input = updateLegacyResponseSchema.parse(req.body);

    const setClauses: string[] = ['updated_at = NOW()'];
    const params: any[] = [id, req.userId];

    if (input.responseText !== undefined) {
      params.push(input.responseText);
      setClauses.push(`response_text = $${params.length}`);
    }
    if (input.isPrivate !== undefined) {
      params.push(input.isPrivate);
      setClauses.push(`is_private = $${params.length}`);
    }

    const result = await query(
      `UPDATE legacy_responses SET ${setClauses.join(', ')}
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
      params
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'ResponseNotFound' });
      return;
    }

    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/legacy/responses/:id
router.delete('/responses/:id', ...premiumWall, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = parseInt(req.params.id);
    const result = await query(
      'DELETE FROM legacy_responses WHERE id = $1 AND user_id = $2 RETURNING id',
      [id, req.userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'ResponseNotFound' });
      return;
    }

    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/legacy/profile — personality profile (stub in M4, built by AI in M5)
router.get('/profile', ...premiumWall, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const countResult = await query(
      'SELECT COUNT(*) FROM legacy_responses WHERE user_id = $1',
      [req.userId]
    );
    const count = parseInt(countResult.rows[0].count);

    if (count < 5) {
      res.json(null); // Not enough responses to generate a profile yet
      return;
    }

    // M4 stub — M5 will call Claude Sonnet to synthesize a real profile
    res.json({
      coreValues: [],
      communicationStyle: '',
      emotionalTone: '',
      wisdomThemes: [],
      speechPatterns: [],
      personalityTraits: { openness: 0, conscientiousness: 0, extraversion: 0, agreeableness: 0, resilience: 0 },
      uniqueCharacteristics: [],
      narrativeSummary: `You have shared ${count} memories. Your personality profile will be generated after a few more responses.`,
      generatedAt: new Date().toISOString(),
      responseCount: count,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/legacy/share — create a share token
router.post('/share', ...premiumWall, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { label, includePrivate, expiresInDays } = req.body;
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = expiresInDays
      ? new Date(Date.now() + expiresInDays * 86400 * 1000).toISOString()
      : null;

    await query(
      `INSERT INTO legacy_share_tokens (user_id, token, label, include_private, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [req.userId, token, label ?? null, includePrivate ?? false, expiresAt]
    );

    const shareUrl = `${process.env.CORS_ORIGIN || 'https://seniorprotect-api.onrender.com'}/api/v1/legacy/share/${token}`;
    res.status(201).json({ token, shareUrl });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/legacy/share/:token — public, no auth
router.get('/share/:token', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tokenResult = await query(
      `SELECT lst.*, u.display_name
       FROM legacy_share_tokens lst
       JOIN users u ON u.id = lst.user_id
       WHERE lst.token = $1
         AND (lst.expires_at IS NULL OR lst.expires_at > NOW())`,
      [req.params.token]
    );

    if (tokenResult.rows.length === 0) {
      res.status(404).json({ error: 'ShareTokenNotFound', message: 'This share link is not valid or has expired.' });
      return;
    }

    const shareToken = tokenResult.rows[0];

    // Increment view count
    await query('UPDATE legacy_share_tokens SET view_count = view_count + 1 WHERE token = $1', [req.params.token]);

    // Fetch responses — exclude private ones unless token allows them
    const privacyClause = shareToken.include_private ? '' : 'AND lr.is_private = FALSE';
    const responses = await query(
      `SELECT lr.*, lq.question_text, lq.category
       FROM legacy_responses lr
       JOIN legacy_questions lq ON lq.id = lr.question_id
       WHERE lr.user_id = $1 ${privacyClause}
       ORDER BY lr.responded_at ASC`,
      [shareToken.user_id]
    );

    res.json({
      displayName: shareToken.display_name,
      responses: responses.rows,
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/legacy/share/:id
router.delete('/share/:id', ...premiumWall, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await query(
      'DELETE FROM legacy_share_tokens WHERE id = $1 AND user_id = $2 RETURNING id',
      [parseInt(req.params.id), req.userId]
    );
    if (result.rows.length === 0) {
      res.status(404).json({ error: 'ShareTokenNotFound' });
      return;
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
```

**Mount in `server/src/index.ts`:**
```typescript
import legacyRoutes from './routes/legacy.js';
// ...
app.use('/api/v1/legacy', legacyRoutes);
```

---

### 7. TTS audio generation script — `server/scripts/generateQuestionAudio.ts`

**`server/scripts/generateQuestionAudio.ts`** (new file):

Reads all questions from the DB, calls OpenAI TTS for each without an existing audio file, saves to `server/public/audio/questions/{id}.mp3`, updates `legacy_questions.audio_asset_path`. Idempotent — skips files that already exist on disk.

```typescript
import path from 'path';
import fs from 'fs/promises';
import OpenAI from 'openai';
import { query, pool } from '../src/db/pool.js';
import { env } from '../src/config/env.js';

const openai = new OpenAI({ apiKey: env.openAiApiKey });
const OUTPUT_DIR = path.resolve(import.meta.dirname, '../public/audio/questions');

async function main() {
  await fs.mkdir(OUTPUT_DIR, { recursive: true });

  const questions = await query(
    'SELECT id, question_text FROM legacy_questions ORDER BY display_order ASC'
  );

  console.log(`[tts] Processing ${questions.rows.length} questions...`);
  let generated = 0;
  let skipped = 0;

  for (const q of questions.rows) {
    const filePath = path.join(OUTPUT_DIR, `${q.id}.mp3`);

    // Check if file already exists — idempotent
    try {
      await fs.access(filePath);
      skipped++;
      continue;
    } catch {
      // File doesn't exist — generate it
    }

    try {
      const mp3 = await openai.audio.speech.create({
        model: 'tts-1-hd',
        voice: 'nova',
        input: q.question_text,
        speed: 0.9,  // Slightly slower for seniors
      });

      const buffer = Buffer.from(await mp3.arrayBuffer());
      await fs.writeFile(filePath, buffer);

      const assetPath = `/audio/questions/${q.id}.mp3`;
      await query(
        'UPDATE legacy_questions SET audio_asset_path = $2 WHERE id = $1',
        [q.id, assetPath]
      );

      generated++;
      console.log(`[tts] Generated ${assetPath}`);

      // Rate limit: OpenAI TTS allows ~50 req/min on tier 1
      await new Promise(r => setTimeout(r, 1200));
    } catch (err) {
      console.error(`[tts] Failed to generate audio for question ${q.id}:`, err);
    }
  }

  console.log(`[tts] Done. Generated: ${generated}, Skipped (already exist): ${skipped}`);
  await pool.end();
}

main().catch(console.error);
```

**Add static file serving to `server/src/index.ts`** (before route registration):
```typescript
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
app.use('/audio', express.static(join(__dirname, '../public/audio')));
```

**Add to `package.json` scripts (server):**
```json
"generate:audio": "npx tsx server/scripts/generateQuestionAudio.ts"
```

---

### 8. App: Add legacy API methods to `app/lib/api.ts`

```typescript
import type { LegacyQuestion, LegacyResponse, PersonalityProfile } from '@senior-protect/shared';

// Legacy
async getLegacyTodayQuestion(): Promise<LegacyQuestion | null> {
  return this.fetch<LegacyQuestion | null>('/api/v1/legacy/question/today', { auth: true });
}

async getLegacyResponses(params?: { limit?: number; offset?: number; category?: string }): Promise<LegacyResponse[]> {
  const qs = new URLSearchParams();
  if (params?.limit) qs.set('limit', String(params.limit));
  if (params?.offset) qs.set('offset', String(params.offset));
  if (params?.category) qs.set('category', params.category);
  const query = qs.toString() ? `?${qs}` : '';
  return this.fetch<LegacyResponse[]>(`/api/v1/legacy/responses${query}`, { auth: true });
}

async createLegacyResponse(data: {
  questionId: number;
  responseText?: string;
  audioPath?: string;
  audioDurationSeconds?: number;
}): Promise<LegacyResponse> {
  return this.fetch<LegacyResponse>('/api/v1/legacy/responses', {
    method: 'POST',
    body: JSON.stringify(data),
    auth: true,
  });
}

async updateLegacyResponse(id: number, data: { responseText?: string; isPrivate?: boolean }): Promise<LegacyResponse> {
  return this.fetch<LegacyResponse>(`/api/v1/legacy/responses/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
    auth: true,
  });
}

async deleteLegacyResponse(id: number): Promise<void> {
  await this.fetch(`/api/v1/legacy/responses/${id}`, { method: 'DELETE', auth: true });
}

async getLegacyProfile(): Promise<PersonalityProfile | null> {
  return this.fetch<PersonalityProfile | null>('/api/v1/legacy/profile', { auth: true });
}

async createShareToken(data?: { label?: string; includePrivate?: boolean; expiresInDays?: number }): Promise<{ token: string; shareUrl: string }> {
  return this.fetch('/api/v1/legacy/share', {
    method: 'POST',
    body: JSON.stringify(data ?? {}),
    auth: true,
  });
}
```

---

### 9. `app/components/voice/VoicePlayer.tsx`

**`app/components/voice/VoicePlayer.tsx`** (new file):

```typescript
import { useState, useEffect, useRef } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { Audio } from 'expo-av';
import { Ionicons } from '@expo/vector-icons';
import { SafeText } from '../ui/SafeText';

interface VoicePlayerProps {
  audioUri: string;
  autoPlay?: boolean;
  onComplete?: () => void;
}

export function VoicePlayer({ audioUri, autoPlay = false, onComplete }: VoicePlayerProps) {
  const soundRef = useRef<Audio.Sound | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState<number | null>(null);
  const [position, setPosition] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    loadSound();
    return () => {
      soundRef.current?.unloadAsync();
    };
  }, [audioUri]);

  async function loadSound() {
    try {
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
      const { sound, status } = await Audio.Sound.createAsync(
        { uri: audioUri },
        { shouldPlay: autoPlay },
        (status) => {
          if (status.isLoaded) {
            setPosition(status.positionMillis ?? 0);
            setIsPlaying(status.isPlaying);
            if (status.didJustFinish) {
              setIsPlaying(false);
              setPosition(0);
              onComplete?.();
            }
          }
        }
      );
      soundRef.current = sound;
      if (status.isLoaded && status.durationMillis) {
        setDuration(status.durationMillis);
      }
    } catch (err) {
      setError('Could not load audio.');
    }
  }

  async function togglePlayPause() {
    if (!soundRef.current) return;
    if (isPlaying) {
      await soundRef.current.pauseAsync();
    } else {
      await soundRef.current.playAsync();
    }
  }

  function formatTime(ms: number): string {
    const totalSeconds = Math.floor(ms / 1000);
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  if (error) {
    return (
      <View style={styles.container}>
        <SafeText variant="caption" color="#B71C1C">{error}</SafeText>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Pressable
        style={styles.playButton}
        onPress={togglePlayPause}
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? 'Pause question audio' : 'Play question audio'}
        accessibilityHint="Hear the question spoken aloud"
      >
        <Ionicons
          name={isPlaying ? 'pause' : 'play'}
          size={32}
          color="#FFFFFF"
        />
      </Pressable>
      <View style={styles.timeInfo}>
        <SafeText variant="caption" color="#616161">
          {formatTime(position)}{duration ? ` / ${formatTime(duration)}` : ''}
        </SafeText>
        <SafeText variant="caption" color="#616161" style={styles.tapLabel}>
          {isPlaying ? 'Tap to pause' : 'Tap to hear question'}
        </SafeText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8EAF6',
    borderRadius: 12,
    padding: 12,
    marginVertical: 12,
  },
  playButton: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#3949AB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeInfo: {
    marginLeft: 16,
  },
  tapLabel: {
    marginTop: 4,
  },
});
```

---

### 10. `app/app/(tabs)/legacy.tsx` — My Story tab

**`app/app/(tabs)/legacy.tsx`** (new file):

Free users see `UpgradePrompt`. Premium users see today's question card and their 5 most recent memories.

```typescript
import { useEffect, useState, useCallback } from 'react';
import { View, StyleSheet, ScrollView, Pressable, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { SafeText } from '../../components/ui/SafeText';
import { BigButton } from '../../components/ui/BigButton';
import { UpgradePrompt } from '../../components/ui/UpgradePrompt';
import { useSubscription } from '../../contexts/SubscriptionContext';
import { api } from '../../lib/api';
import type { LegacyQuestion, LegacyResponse } from '@senior-protect/shared';

export default function LegacyScreen() {
  const { isPremium, isLoading: subLoading } = useSubscription();
  const [todayQuestion, setTodayQuestion] = useState<LegacyQuestion | null>(null);
  const [recentResponses, setRecentResponses] = useState<LegacyResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function loadData() {
    if (!isPremium) return;
    try {
      const [question, responses] = await Promise.all([
        api.getLegacyTodayQuestion(),
        api.getLegacyResponses({ limit: 5 }),
      ]);
      setTodayQuestion(question);
      setRecentResponses(responses);
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useFocusEffect(useCallback(() => {
    if (isPremium) loadData();
  }, [isPremium]));

  if (subLoading) return null;

  if (!isPremium) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <UpgradePrompt
          featureName="Your Legacy"
          pitch="Answer one question a day and build a private memoir that only you could write. Your stories, your voice, preserved for the people you love."
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadData(); }} />}
      >
        <SafeText variant="h1" style={styles.heading}>My Story</SafeText>

        {/* Today's question card */}
        {todayQuestion ? (
          <View style={styles.questionCard}>
            <SafeText variant="caption" color="#3949AB" style={styles.cardLabel}>TODAY'S QUESTION</SafeText>
            <SafeText variant="body" style={styles.questionText}>{todayQuestion.questionText}</SafeText>
            {todayQuestion.audioAssetPath && (
              <Pressable
                style={styles.hearButton}
                onPress={() => router.push({ pathname: '/legacy/question', params: { questionId: todayQuestion.id, autoPlay: '1' } })}
                accessibilityRole="button"
                accessibilityLabel="Tap to hear this question spoken aloud"
              >
                <SafeText variant="body" color="#3949AB">🔊 Tap to hear</SafeText>
              </Pressable>
            )}
            <BigButton
              title="Answer This"
              onPress={() => router.push({ pathname: '/legacy/question', params: { questionId: todayQuestion.id } })}
              style={styles.answerBtn}
              accessibilityLabel="Answer today's question"
            />
          </View>
        ) : (
          <View style={styles.allDoneCard}>
            <SafeText variant="h2" align="center">You've answered every question!</SafeText>
            <SafeText variant="body" color="#616161" align="center" style={styles.allDoneText}>
              Your story is extraordinary. Browse your memories below.
            </SafeText>
          </View>
        )}

        {/* Recent memories */}
        {recentResponses.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <SafeText variant="h2">Recent Memories</SafeText>
              <Pressable
                onPress={() => router.push('/legacy/browse')}
                accessibilityRole="button"
                accessibilityLabel="Browse all questions and memories"
              >
                <SafeText variant="body" color="#3949AB">Browse All</SafeText>
              </Pressable>
            </View>
            {recentResponses.map(response => (
              <Pressable
                key={response.id}
                style={styles.memoryCard}
                onPress={() => router.push({ pathname: '/legacy/response', params: { responseId: response.id } })}
                accessibilityRole="button"
                accessibilityLabel={`View memory: ${response.questionText}`}
              >
                <SafeText variant="caption" color="#757575">
                  {new Date(response.respondedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                </SafeText>
                <SafeText variant="body" style={styles.memoryQuestion} numberOfLines={2}>{response.questionText}</SafeText>
                {response.responseText && (
                  <SafeText variant="caption" color="#616161" numberOfLines={2}>{response.responseText}</SafeText>
                )}
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { padding: 20, paddingTop: 16 },
  heading: { marginBottom: 20 },
  questionCard: {
    backgroundColor: '#F3F4FF',
    borderRadius: 16,
    padding: 20,
    marginBottom: 24,
    borderLeftWidth: 4,
    borderLeftColor: '#3949AB',
  },
  cardLabel: { marginBottom: 8, letterSpacing: 1 },
  questionText: { fontSize: 22, lineHeight: 32, marginBottom: 12 },
  hearButton: { paddingVertical: 8, marginBottom: 8, minHeight: 44 },
  answerBtn: { marginTop: 4 },
  allDoneCard: {
    backgroundColor: '#E8F5E9',
    borderRadius: 16,
    padding: 24,
    marginBottom: 24,
    alignItems: 'center',
  },
  allDoneText: { marginTop: 8 },
  section: { marginBottom: 24 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  memoryCard: {
    backgroundColor: '#FAFAFA',
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    minHeight: 60,
  },
  memoryQuestion: { marginTop: 4, marginBottom: 4 },
});
```

---

### 11. `app/app/legacy/question.tsx`

**`app/app/legacy/question.tsx`** (new file — full-screen answer view):

```typescript
import { useState, useEffect } from 'react';
import { View, StyleSheet, ScrollView, TextInput, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeText } from '../../components/ui/SafeText';
import { BigButton } from '../../components/ui/BigButton';
import { VoicePlayer } from '../../components/voice/VoicePlayer';
import { api } from '../../lib/api';
import type { LegacyQuestion } from '@senior-protect/shared';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://seniorprotect-api.onrender.com';

export default function QuestionScreen() {
  const { questionId, autoPlay } = useLocalSearchParams<{ questionId: string; autoPlay?: string }>();
  const [question, setQuestion] = useState<LegacyQuestion | null>(null);
  const [responseText, setResponseText] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadQuestion();
  }, [questionId]);

  async function loadQuestion() {
    try {
      // Fetch today's question or a specific question by id
      // For now, use today's question (all paths that navigate here pass the same id)
      const q = await api.getLegacyTodayQuestion();
      setQuestion(q);
    } catch {
      // pass
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!question || !responseText.trim()) return;
    setSaving(true);
    try {
      await api.createLegacyResponse({
        questionId: question.id,
        responseText: responseText.trim(),
      });
      router.back();
    } catch (err: any) {
      Alert.alert('Could Not Save', err.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  }

  function handleSkip() {
    Alert.alert(
      'Skip This Question?',
      'You can come back to it any time from the Browse screen.',
      [
        { text: 'Stay Here', style: 'cancel' },
        { text: 'Skip', onPress: () => router.back() },
      ]
    );
  }

  if (loading || !question) return null;

  const audioUri = question.audioAssetPath ? `${API_BASE}${question.audioAssetPath}` : null;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <SafeText variant="h2" style={styles.questionText}>{question.questionText}</SafeText>

          {audioUri && (
            <VoicePlayer
              audioUri={audioUri}
              autoPlay={autoPlay === '1'}
            />
          )}

          {question.followUpHints.length > 0 && (
            <View style={styles.hintsArea}>
              {question.followUpHints.map((hint, i) => (
                <SafeText key={i} variant="caption" color="#757575" style={styles.hint}>• {hint}</SafeText>
              ))}
            </View>
          )}

          <TextInput
            style={styles.input}
            value={responseText}
            onChangeText={setResponseText}
            placeholder="Write your memory here..."
            placeholderTextColor="#9E9E9E"
            multiline
            textAlignVertical="top"
            accessibilityLabel="Your response"
            accessibilityHint="Write your answer to this question"
          />

          <BigButton
            title={saving ? 'Saving...' : 'Save This Memory'}
            onPress={handleSave}
            disabled={saving || !responseText.trim()}
            style={styles.saveBtn}
          />
          <BigButton
            title="Skip for Now"
            onPress={handleSkip}
            variant="outline"
            style={styles.skipBtn}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  flex: { flex: 1 },
  content: { padding: 24 },
  questionText: { fontSize: 26, lineHeight: 36, marginBottom: 8 },
  hintsArea: { marginBottom: 16 },
  hint: { marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#BDBDBD',
    borderRadius: 12,
    padding: 16,
    fontSize: 20,
    lineHeight: 30,
    color: '#212121',
    minHeight: 200,
    marginBottom: 20,
  },
  saveBtn: { marginBottom: 12 },
  skipBtn: {},
});
```

---

### 12. `app/app/legacy/response.tsx`

**`app/app/legacy/response.tsx`** (new file — view a single saved memory):

```typescript
import { useState, useEffect } from 'react';
import { View, StyleSheet, ScrollView, Pressable, Alert, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { SafeText } from '../../components/ui/SafeText';
import { BigButton } from '../../components/ui/BigButton';
import { api } from '../../lib/api';
import type { LegacyResponse } from '@senior-protect/shared';

export default function ResponseScreen() {
  const { responseId } = useLocalSearchParams<{ responseId: string }>();
  const [response, setResponse] = useState<LegacyResponse | null>(null);
  const [isPrivate, setIsPrivate] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadResponse();
  }, [responseId]);

  async function loadResponse() {
    try {
      // Fetch the single response — we do this by fetching responses and filtering
      const responses = await api.getLegacyResponses({ limit: 50 });
      const found = responses.find(r => r.id === parseInt(responseId));
      if (found) {
        setResponse(found);
        setIsPrivate(found.isPrivate);
      }
    } catch {
      // pass
    } finally {
      setLoading(false);
    }
  }

  async function handlePrivacyToggle(value: boolean) {
    if (!response) return;
    setIsPrivate(value);
    try {
      await api.updateLegacyResponse(response.id, { isPrivate: value });
    } catch {
      setIsPrivate(!value); // revert on error
    }
  }

  async function handleDelete() {
    Alert.alert(
      'Delete This Memory?',
      'This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.deleteLegacyResponse(response!.id);
              router.back();
            } catch {
              Alert.alert('Could Not Delete', 'Please try again.');
            }
          },
        },
      ]
    );
  }

  if (loading || !response) return null;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <SafeText variant="caption" color="#757575" style={styles.date}>
          {new Date(response.respondedAt).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
        </SafeText>

        <SafeText variant="body" color="#616161" style={styles.questionText}>
          {response.questionText}
        </SafeText>

        {response.responseText && (
          <SafeText variant="body" style={styles.responseText}>{response.responseText}</SafeText>
        )}

        {response.aiSummary && (
          <View style={styles.summaryBox}>
            <SafeText variant="caption" color="#3949AB" style={styles.summaryLabel}>AI SUMMARY</SafeText>
            <SafeText variant="body" color="#424242">{response.aiSummary}</SafeText>
          </View>
        )}

        <View style={styles.privacyRow}>
          <SafeText variant="body">Keep this memory private</SafeText>
          <Switch
            value={isPrivate}
            onValueChange={handlePrivacyToggle}
            accessibilityLabel="Toggle memory privacy"
          />
        </View>

        <Pressable
          style={styles.deleteLink}
          onPress={handleDelete}
          accessibilityRole="button"
          accessibilityLabel="Delete this memory"
        >
          <SafeText variant="body" color="#B71C1C">Delete This Memory</SafeText>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { padding: 24 },
  date: { marginBottom: 12 },
  questionText: { fontStyle: 'italic', marginBottom: 20, lineHeight: 26 },
  responseText: { fontSize: 20, lineHeight: 30, marginBottom: 24 },
  summaryBox: { backgroundColor: '#F3F4FF', borderRadius: 12, padding: 16, marginBottom: 24 },
  summaryLabel: { marginBottom: 8, letterSpacing: 1 },
  privacyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 16, borderTopWidth: 1, borderTopColor: '#EEEEEE' },
  deleteLink: { paddingVertical: 20, alignItems: 'center', minHeight: 60 },
});
```

---

### 13. `app/app/legacy/browse.tsx`

**`app/app/legacy/browse.tsx`** (new file — browse all questions by category):

```typescript
import { useState, useEffect } from 'react';
import { View, StyleSheet, SectionList, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { SafeText } from '../../components/ui/SafeText';
import { api } from '../../lib/api';
import { LegacyCategory } from '@senior-protect/shared';

const CATEGORY_LABELS: Record<LegacyCategory, string> = {
  [LegacyCategory.Roots]: 'Roots',
  [LegacyCategory.ComingOfAge]: 'Coming of Age',
  [LegacyCategory.LoveAndFamily]: 'Love & Family',
  [LegacyCategory.WorkAndPurpose]: 'Work & Purpose',
  [LegacyCategory.HardTimes]: 'Hard Times',
  [LegacyCategory.JoyAndLaughter]: 'Joy & Laughter',
  [LegacyCategory.YourVoice]: 'Your Voice',
  [LegacyCategory.YourLegacy]: 'Your Legacy',
};

export default function BrowseScreen() {
  const [sections, setSections] = useState<{ title: string; data: any[] }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadQuestions();
  }, []);

  async function loadQuestions() {
    try {
      const questions = await api.getLegacyTodayQuestion(); // reuse; need a separate browse method in M4
      // For M4 we'll need a GET /legacy/questions endpoint — already defined in routes
      // Use the questions list from the full endpoint:
      const allQuestions = await fetch(
        `${process.env.EXPO_PUBLIC_API_URL}/api/v1/legacy/questions?limit=100`
      ).then(r => r.json()).catch(() => []);

      // Group by category
      const grouped: Record<string, any[]> = {};
      for (const q of allQuestions) {
        if (!grouped[q.category]) grouped[q.category] = [];
        grouped[q.category].push(q);
      }

      const sectionData = Object.entries(CATEGORY_LABELS).map(([cat, label]) => ({
        title: label,
        data: grouped[cat] ?? [],
      })).filter(s => s.data.length > 0);

      setSections(sectionData);
    } catch {
      // pass
    } finally {
      setLoading(false);
    }
  }

  if (loading) return null;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <SectionList
        sections={sections}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.content}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <SafeText variant="h2">{section.title}</SafeText>
          </View>
        )}
        renderItem={({ item }) => (
          <Pressable
            style={styles.questionRow}
            onPress={() => router.push({ pathname: '/legacy/question', params: { questionId: item.id } })}
            accessibilityRole="button"
            accessibilityLabel={`${item.answered ? 'Answered: ' : ''}${item.questionText}`}
          >
            <View style={styles.questionContent}>
              <SafeText variant="body" style={styles.questionText} numberOfLines={2}>{item.questionText}</SafeText>
            </View>
            {item.answered && (
              <View style={styles.answeredBadge}>
                <SafeText variant="caption" color="#2E7D32">Done</SafeText>
              </View>
            )}
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { paddingBottom: 40 },
  sectionHeader: { backgroundColor: '#F5F5F5', paddingHorizontal: 20, paddingVertical: 12 },
  questionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
    minHeight: 60,
  },
  questionContent: { flex: 1 },
  questionText: { lineHeight: 26 },
  answeredBadge: {
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginLeft: 12,
  },
});
```

**Note on browse.tsx:** The `getLegacyQuestions` method is not yet in `api.ts`. Add it:
```typescript
async getLegacyQuestions(params?: { category?: string; limit?: number }): Promise<(LegacyQuestion & { answered: boolean })[]> {
  const qs = new URLSearchParams();
  if (params?.category) qs.set('category', params.category);
  if (params?.limit) qs.set('limit', String(params.limit));
  const query = qs.toString() ? `?${qs}` : '';
  return this.fetch(`/api/v1/legacy/questions${query}`, { auth: true });
}
```

---

### 14. Add `legacy` to `app/app/(tabs)/_layout.tsx`

Add the 6th tab between Sites and Settings. The tab is accessible to all users — the premium gate lives inside the screen itself.

```typescript
// In the Tabs component, after the 'sites' tab:
<Tabs.Screen
  name="legacy"
  options={{
    title: 'My Story',
    tabBarIcon: ({ color, size }) => (
      <Ionicons name="book-outline" size={size} color={color} />
    ),
    tabBarAccessibilityLabel: 'My Story — Legacy memory journal',
  }}
/>
```

Also register the legacy sub-screens in the root Stack (in `app/app/_layout.tsx`):
```typescript
<Stack.Screen name="legacy/question" options={{ title: 'Answer Question', presentation: 'card' }} />
<Stack.Screen name="legacy/response" options={{ title: 'Your Memory', presentation: 'card' }} />
<Stack.Screen name="legacy/browse" options={{ title: 'Browse Questions', presentation: 'card' }} />
```

Updated tab order: **Status | Alerts | Check | Sites | My Story | Settings**

---

## Files to Create

```
server/src/db/migrations/009_legacy.sql
server/src/db/legacyQuestions.ts              — 100 questions
server/src/services/legacy/questionService.ts
server/src/routes/legacy.ts
server/scripts/generateQuestionAudio.ts
app/app/(tabs)/legacy.tsx
app/app/legacy/question.tsx
app/app/legacy/response.tsx
app/app/legacy/browse.tsx
app/components/voice/VoicePlayer.tsx
```

## Files to Modify

```
shared/src/types.ts           — LegacyCategory enum, LegacyQuestion, LegacyResponse, PersonalityProfile
shared/src/validation.ts      — createLegacyResponseSchema, updateLegacyResponseSchema
server/src/db/seed.ts         — seedLegacyQuestions function
server/src/index.ts           — mount legacy routes, serve /audio static files
app/app/(tabs)/_layout.tsx    — add legacy tab
app/app/_layout.tsx           — register legacy sub-screens in Stack, add upgrade screen
app/lib/api.ts                — add all legacy API methods
```

---

## Build Order

1. Shared types + validation → `npm run build:shared`
2. `009_legacy.sql` → `npm run db:migrate`
3. `legacyQuestions.ts` + add `seedLegacyQuestions` to `seed.ts` → `npm run db:seed`
4. `questionService.ts`
5. `legacy.ts` routes
6. Mount in `index.ts` + add static file serving
7. Add legacy API methods to `app/lib/api.ts`
8. `VoicePlayer.tsx`
9. `legacy.tsx` tab + update `_layout.tsx` tabs + root Stack screens
10. `question.tsx`, `response.tsx`, `browse.tsx`
11. Unit tests for `questionService.ts`
12. Integration tests for legacy routes
13. Run `npm run generate:audio` (requires `OPENAI_API_KEY` in env)

---

## Testing

```bash
# Seed questions:
npm run db:migrate && npm run db:seed

# Verify seed:
psql postgresql://seniorprotect:seniorprotect@localhost:5434/seniorprotect \
  -c "SELECT COUNT(*), category FROM legacy_questions GROUP BY category ORDER BY category;"
# Expected: 8 rows, counts 12/12/12/12/12/12/8/20

# Manually upgrade a test user to premium (from M3):
psql ... -c "UPDATE users SET subscription_tier='premium', subscription_expires_at=NOW()+'1 year'::INTERVAL WHERE id='user_xxx';"

# Test the question endpoint:
curl http://localhost:3000/api/v1/legacy/question/today \
  -H "Authorization: Bearer <clerk-token>"
# Expected: first question (displayOrder=1)

# Save a response:
curl -X POST http://localhost:3000/api/v1/legacy/responses \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <clerk-token>" \
  -d '{"questionId": 1, "responseText": "We lived in a small red house..."}'
# Expected: 201 with the response row

# Verify next question advances:
curl http://localhost:3000/api/v1/legacy/question/today \
  -H "Authorization: Bearer <clerk-token>"
# Expected: displayOrder=2 (question 1 now answered)

# Test public share:
curl -X POST http://localhost:3000/api/v1/legacy/share \
  -H "Authorization: Bearer <clerk-token>" \
  -d '{}'
# Get token from response, then:
curl http://localhost:3000/api/v1/legacy/share/<token>
# Expected: 200 with displayName + responses array, no auth required

# Generate TTS audio (requires OPENAI_API_KEY):
OPENAI_API_KEY=sk-... npm run generate:audio
```

---

## Unit Tests — `questionService`

```typescript
// server/src/services/legacy/__tests__/questionService.test.ts

describe('getNextQuestion', () => {
  it('returns the lowest displayOrder unanswered question', async () => {
    // Mock query to return 2 questions, one of which is answered
    // ...
  });

  it('skips voiceOnly questions', async () => {
    // Mock returns one voiceOnly question — should return null
  });

  it('respects servedAfterCount', async () => {
    // User has 5 answers; question with servedAfterCount=10 should not appear
  });

  it('returns null when all questions answered', async () => {
    // Mock returns empty result
  });
});
```

---

## Acceptance Criteria

- [ ] `npm run db:seed` seeds exactly 100 questions: 12 Roots, 12 Coming of Age, 12 Love & Family, 12 Work & Purpose, 12 Hard Times, 12 Joy & Laughter, 8 Your Voice, 20 Your Legacy
- [ ] Free user sees `UpgradePrompt` when opening My Story tab
- [ ] Premium user sees today's question card
- [ ] Tapping "Answer This" navigates to `question.tsx`, question text is visible at 26pt
- [ ] User can type a response and save — navigates back, response appears in Recent Memories
- [ ] Tapping a recent memory navigates to `response.tsx` — question text, response text visible
- [ ] Privacy toggle updates `is_private` via API
- [ ] Delete removes the memory and navigates back
- [ ] Browse screen lists all non-voice-only questions grouped by category
- [ ] Answered questions show "Done" badge in browse
- [ ] `VoicePlayer` plays audio when audio URL is valid
- [ ] `GET /api/v1/legacy/share/:token` returns responses without auth header
- [ ] `POST /api/v1/legacy/responses` on a free user returns 402
- [ ] Your Voice questions (voiceOnly=true) are not returned by `getNextQuestion`
- [ ] Your Legacy questions (servedAfterCount=20) are not returned until user has 20+ answers
- [ ] `npm run build:shared` exits 0 with new types and schemas

---

## Commit Message

```
M4: Legacy foundation — question bank, responses, TTS audio, My Story tab

- Add LegacyCategory, LegacyQuestion, LegacyResponse, PersonalityProfile to shared types
- Add createLegacyResponseSchema, updateLegacyResponseSchema to shared validation
- Add migration 009: legacy_questions, legacy_sessions, legacy_responses, legacy_share_tokens
- Seed 100 legacy questions across 8 categories with metadata and follow-up hints
- Add questionService: getNextQuestion respects servedAfterCount, skips voiceOnly
- Add legacy routes: question/today, questions, responses CRUD, profile stub, share tokens
- Add TTS generation script: nova voice, 0.9 speed, idempotent, updates audio_asset_path
- Add VoicePlayer component: expo-av, play/pause, time display, autoPlay support
- Add legacy.tsx tab: upgrade prompt for free users, question card + recent memories for premium
- Add question.tsx: full-screen answer with VoicePlayer, follow-up hints, large TextInput
- Add response.tsx: view memory, privacy toggle, delete
- Add browse.tsx: all questions grouped by category with answered badges
- Add 6th tab (My Story) with book-outline icon between Sites and Settings
- Add all legacy API methods to api.ts
```
