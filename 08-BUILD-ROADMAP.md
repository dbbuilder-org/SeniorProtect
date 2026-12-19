# SeniorProtect — Implementation Roadmap
## From Current State to Shipped Product

*Written April 2026. Based on actual codebase audit.*

---

## Where We Are

The project has a solid foundation: Clerk auth is wired, the analysis engine tests pass (82/82), migrations 001–004 are defined, and the general architecture is sound. But there are real gaps between what's started and what works end-to-end.

**What actually works today:**
- Clerk authentication (server middleware + app context)
- Analysis engine (pattern matching, URL analysis, scoring — all tested)
- Trusted sites seed data (75 sites)
- Alerts tab (FTC + news aggregation with Redis caching)
- Settings tab (text size, sign-out)
- Home tab (zip modal, favorites display)

**What is started but broken or incomplete:**
- `localResourceAgent.ts` — SQL bug on line 211 (`ON CONFLICT ... WHERE` is invalid PostgreSQL syntax)
- `index.tsx` — zip modal fires every session instead of once; silent error if server zip sync fails
- `sites.ts` route — POST endpoint missing auth guard
- `env.ts` — no startup validation (missing required keys fail silently)
- `shared/src/types.ts` — `LocalSite` interface missing; `GeoArea` missing
- `shared/src/validation.ts` — missing schemas for sites, user, local sites
- `req.userId` — not typed on Express Request (TypeScript error throughout server)

**What is missing entirely:**
- `check.ts` route — the core threat-check endpoints (referenced in `index.ts`, never provided in audit; likely exists but not seen)
- App screens: `check-email.tsx`, `check-text.tsx`, `check-results.tsx`, `sites.tsx` — referenced in tab layout but status unknown
- Auth screens: `(auth)/login.tsx`, `(auth)/register.tsx` — referenced in root layout
- Subscription infrastructure (RevenueCat/Stripe) — none
- Legacy feature — none
- Voice interface — none

**Architectural decisions needed before building:**
1. Audio storage: Cloudflare R2 (recommended — S3-compatible, cheap egress, no vendor lock-in)
2. In-app subscriptions: RevenueCat (required for App Store; handles iOS/Android + webhook to server)
3. TTS: OpenAI `tts-1-hd` with `nova` voice
4. STT: OpenAI Whisper `whisper-1`
5. AI synthesis: Anthropic Claude (Haiku for per-response, Sonnet for profile)

---

## Milestone Overview

| # | Milestone | Duration | Delivers |
|---|-----------|----------|---------|
| 0 | Audit & Stabilize | Week 1 | Clean baseline, all bugs fixed, committed |
| 1 | Protection Core | Weeks 2–4 | All check flows working end-to-end |
| 2 | App Foundation | Weeks 4–6 | Auth, navigation, all screens functional |
| 3 | Subscription Infrastructure | Weeks 6–8 | RevenueCat, payments, premium gating |
| 4 | Legacy Foundation | Weeks 8–11 | My Story tab, text responses, TTS questions |
| 5 | Voice Input (STT) | Weeks 11–13 | Voice responses, audio storage, Companion Mode |
| 6 | AI Synthesis | Weeks 13–15 | Claude analysis, personality profile, My Story narrative |
| 7 | Voice for Protection | Weeks 15–16 | Spoken check input, spoken results, alert narration |
| 8 | Family Sharing | Weeks 16–18 | Share tokens, family view, PDF export |
| 9 | Behavioral Protection | Weeks 18–20 | Impersonation risk, voice fingerprint cross-reference |
| 10 | Production Hardening | Weeks 20–22 | Sentry, performance, Render production config |
| 11 | App Store Launch | Weeks 22–24 | TestFlight → App Store, Play Store |

---

## Milestone 0 — Audit & Stabilize

**Goal:** A clean, committed, all-tests-passing baseline that we can build on without stepping on existing work.

**Why now:** Every subsequent milestone risks making existing bugs worse if we don't fix them first. This is not optional.

### Bug Fixes

**`server/src/services/resources/localResourceAgent.ts` line ~211**
```sql
-- WRONG: WHERE clause not supported in ON CONFLICT without a partial index
ON CONFLICT (place_id) WHERE place_id IS NOT NULL DO UPDATE ...

-- CORRECT: use a conditional insert or handle nulls before upsert
ON CONFLICT (place_id) DO UPDATE SET ...
-- AND move null-place_id rows to a separate INSERT with no conflict clause
```

**`server/src/jobs/resourcePolling.ts`**
```typescript
// WRONG: comparing Date objects with subtraction
const ninetyDaysAgo = new Date();
ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

// FIX: use timestamps consistently
const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
```

**`server/src/routes/sites.ts`**
```typescript
// FIX: add requireAuth to POST route
router.post('/', requireAuth, async (req, res, next) => { ... });
```

### TypeScript Fixes

**`server/src/types/express.d.ts`** — create this file:
```typescript
import 'express';
declare global {
  namespace Express {
    interface Request {
      userId?: string;
      userEmail?: string;
    }
  }
}
```

**`shared/src/types.ts`** — add missing interfaces:
```typescript
export interface LocalSite {
  id: string;
  name: string;
  category: string;
  domain?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  zip_prefix: string;
  place_id?: string;
  is_verified: boolean;
}

export interface GeoArea {
  zip_prefix: string;
  city: string;
  state: string;
  latitude?: number;
  longitude?: number;
}
```

**`shared/src/validation.ts`** — add missing schemas:
```typescript
export const zipCodeSchema = z.string().regex(/^\d{5}$/, 'Must be a 5-digit ZIP code');

export const createTrustedSiteSchema = z.object({
  name: z.string().min(1).max(100),
  domain: z.string().url(),
  category: z.nativeEnum(TrustedSiteCategory),
  description: z.string().max(500).optional(),
});

export const userProfileResponseSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  displayName: z.string().optional(),
  zipCode: z.string().optional(),
  fontSizePreference: z.number().int().min(0).max(4),
});

export const localSiteSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  domain: z.string().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  zip_prefix: z.string(),
  is_verified: z.boolean(),
});
```

**`server/src/config/env.ts`** — add startup validation:
```typescript
// After all env vars are loaded, add:
const required = ['DATABASE_URL', 'CLERK_SECRET_KEY', 'CLERK_PUBLISHABLE_KEY'];
const missing = required.filter(key => !process.env[key]);
if (missing.length > 0 && process.env.NODE_ENV === 'production') {
  throw new Error(`Missing required env vars: ${missing.join(', ')}`);
}
```

### Tasks

- [ ] Fix `localResourceAgent.ts` SQL bug
- [ ] Fix `resourcePolling.ts` date comparison
- [ ] Fix `sites.ts` missing auth guard on POST
- [ ] Create `server/src/types/express.d.ts`
- [ ] Add `LocalSite` and `GeoArea` to `shared/src/types.ts`
- [ ] Add missing Zod schemas to `shared/src/validation.ts`
- [ ] Add startup env validation to `server/src/config/env.ts`
- [ ] Run `npm run db:migrate` to ensure migrations 003 and 004 apply cleanly
- [ ] Run `npm run test:server` — confirm 82 tests pass
- [ ] Read and audit `server/src/routes/check.ts` — document what exists
- [ ] Audit app screens: `check-email.tsx`, `check-text.tsx`, `check-results.tsx`, `sites.tsx` — document actual state
- [ ] Commit everything with message: "M0: Audit, bug fixes, TypeScript stabilization"

**Exit criteria:** `npm run test:server` = 82 pass, 0 fail. TypeScript compiles with 0 errors in server and shared. All known bugs above are fixed.

---

## Milestone 1 — Protection Core (Server)

**Goal:** Every protection feature the free tier promises works correctly, is tested, and behaves correctly under load.

### 1.1 — Check Routes (`server/src/routes/check.ts`)

Verify or complete these endpoints. Each must:
- Require `requireAuth`
- Validate request body via Zod schema
- Hash content (SHA-256) before analysis
- Check Redis cache (TTL: 1 hour) before running analysis
- Store result in `threat_checks` table
- Send Resend danger alert email if `threatLevel === 'danger'`
- Return structured `CheckResult` with `ThreeQuestions`

```typescript
// server/src/routes/check.ts
POST /api/v1/check/email   — body: { subject, sender, body }
POST /api/v1/check/text    — body: { content, sender? }
POST /api/v1/check/url     — body: { url }
```

The `analyzeContent()` call flows through:
```
contentHash → Redis cache check → [cache miss] →
  parallel: patternMatcher + urlAnalyzer + safeBrowsing + phishTank →
  scoringAlgorithm → threeQuestions → store to DB → return result
```

**New:** Add phone check stub (returns `caution` with "phone checking coming soon" signal):
```typescript
POST /api/v1/check/phone  — body: { phoneNumber }
// Phase 1: return static "manual check" result
// Phase 2: Twilio Lookup integration
```

### 1.2 — Rate Limiting Fix

The current global rate limiter (100 req/15 min) applies to everything including health checks. Fix:

```typescript
// server/src/middleware/rateLimiter.ts
export const checkRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,  // 1 hour
  max: 100,                    // per authenticated user
  keyGenerator: (req) => req.userId || req.ip,
  message: { error: 'Too many checks. Limit is 100 per hour.' }
});

export const unauthRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: { error: 'Please sign in for more checks.' }
});
```

Apply `checkRateLimit` only to `/api/v1/check/*` routes.

### 1.3 — User Routes (`server/src/routes/user.ts`)

Add or verify:
```typescript
GET  /api/v1/user/profile        — id, email, displayName, zipCode, fontSizePreference
PUT  /api/v1/user/profile        — update displayName, fontSizePreference
GET  /api/v1/user/checks         — recent threat_checks (limit, offset)
GET  /api/v1/user/statistics     — { totalChecks, dangerCount, cautionCount, safeCount }
PUT  /api/v1/user/zip            — set/update zip code
DELETE /api/v1/user/account      — GDPR deletion (soft delete user + cascade)
```

### 1.4 — Analysis Engine Integration Tests

The analysis engine has 82 unit tests. Add integration tests against a real DB:

```
server/src/routes/__tests__/check.integration.test.ts
server/src/routes/__tests__/user.integration.test.ts
server/src/routes/__tests__/sites.integration.test.ts
```

These run against a test database (separate `DATABASE_URL_TEST` env var, same schema).

```typescript
// Pattern for integration tests:
beforeEach(async () => {
  await pool.query('TRUNCATE threat_checks, users RESTART IDENTITY CASCADE');
});
// Use a real Clerk test token or mock getAuth()
```

### Tasks

- [ ] Read and audit `server/src/routes/check.ts` — fill all gaps
- [ ] Implement Redis caching in check routes (hash → cache check → miss → analyze → cache write)
- [ ] Implement `POST /api/v1/check/phone` stub
- [ ] Split rate limiters: check-specific vs. global
- [ ] Complete all user route endpoints (profile, statistics, account delete)
- [ ] Add Zod validation middleware to all routes that need it
- [ ] Create integration test files for check, user, sites routes
- [ ] Add `RESEND_FROM_EMAIL` to env.ts and validate it exists before sending emails
- [ ] Verify Resend danger alert email sends and formats correctly
- [ ] Run full test suite: target 100+ tests after integration tests added

**Exit criteria:** All protection API endpoints return correct responses, validated by integration tests. Danger alerts send via Resend. Rate limiting works per-user.

---

## Milestone 2 — App Foundation

**Goal:** Every screen in the app works correctly, including auth flows. The app is usable as a free-tier protection tool.

### 2.1 — Auth Screens

Verify or complete `app/app/(auth)/login.tsx` and `app/app/(auth)/register.tsx`. The register flow is two-step (create → email verification). Confirm:

- Clerk `useSignIn` and `useSignUp` hooks are wired correctly
- Verification code screen handles resend
- After auth, `AuthContext` is populated and `api.ts` tokenGetter is wired
- Keyboard avoiding view works on iOS
- All text meets 18pt minimum

### 2.2 — Home Screen (`app/app/(tabs)/index.tsx`)

Fix:
- Zip modal should only show once per install, not every session. Use `AsyncStorage` key `'zip_prompted'` — if set, don't show modal automatically (user can open it from settings)
- Add toast/notification when server zip sync fails (currently silent)
- Fix `LocalSite` type — use the new shared type definition

Add:
- Quick-check buttons (Email, Text, URL, Phone) prominently displayed above favorites
- "Your Protection Level" badge (green if all checks pass, yellow if alerts exist)

### 2.3 — Check Screens

Verify or complete:

**`app/app/(tabs)/check-email.tsx`**
- Subject, sender email, and message body fields (large touch targets, big text)
- Paste button for each field
- "Check This Email" button (BigButton)
- Loading state while API call runs
- Navigates to `check-results.tsx` with result data

**`app/app/(tabs)/check-text.tsx`**
- Single text area for message content
- Sender phone number (optional)
- Paste button
- "Check This Message" button
- Same loading/navigate pattern

**`app/app/check-results.tsx`** (or `(tabs)/check-results.tsx`)
- Full-screen Three Questions display
- Threat level prominently shown with color + icon (green shield / yellow caution / red danger)
- Each question + answer in large text
- "What Should I Do?" action button (opens action sheet based on threat level)
- "Check Another" button
- Save to history (already happens server-side; client just shows confirmation)

### 2.4 — Sites Screen (`app/app/(tabs)/sites.tsx`)

Verify or complete:
- Category filter bar (Banking, Government, Healthcare, Shopping, Social, Email, Utilities)
- Search input (calls `GET /api/v1/sites?q=`)
- Local sites section at top (calls `GET /api/v1/sites/local?zip=` using stored zip)
- Favorite toggle per site (AsyncStorage)
- Safari in-app browser on tap (use `expo-web-browser`)

### 2.5 — Settings Screen (`app/app/(tabs)/settings.tsx`)

Fix:
- Add "Update ZIP Code" entry — opens same zip modal from home screen
- Add "Privacy & Terms" link section
- Fix the `allowFontScaling` TypeScript warning
- Add toast confirmation when font size changes

### 2.6 — Tab Layout

The current tab layout has 6 tabs which is one too many for comfortable thumb navigation. Simplify to 5:

```
Home  |  Check  |  Alerts  |  Trusted Sites  |  Settings
```

Move the email/text/URL check options inside a single "Check" tab with sub-navigation (card layout) rather than separate tabs.

### 2.7 — API Client (`app/lib/api.ts`)

Add proper TypeScript types for all methods:
```typescript
getSites(params?: { q?: string; category?: TrustedSiteCategory }): Promise<TrustedSite[]>
getLocalSites(zip: string): Promise<LocalSite[]>
checkEmail(data: CheckEmailInput): Promise<CheckResult>
checkText(data: CheckTextInput): Promise<CheckResult>
checkUrl(data: CheckUrlInput): Promise<CheckResult>
getUserProfile(): Promise<UserProfile>
setUserZip(zip: string): Promise<void>
getRecentChecks(limit?: number): Promise<ThreatCheck[]>
getUserStats(): Promise<UserStats>
getAlerts(): Promise<Alert[]>
```

Add retry logic for network failures (3 retries with exponential backoff).

### Tasks

- [ ] Audit and fix all auth screens
- [ ] Fix zip modal behavior (one-time prompt)
- [ ] Add quick-check buttons to home screen
- [ ] Audit and complete check-email, check-text, check-results screens
- [ ] Audit and complete sites screen
- [ ] Fix settings screen (zip entry, privacy links, TypeScript warning)
- [ ] Simplify tab layout to 5 tabs
- [ ] Properly type all `api.ts` methods
- [ ] Add retry logic to API client
- [ ] Add `expo-web-browser` for in-app link opening
- [ ] Manual test: full check flow on iOS simulator (email → results → Three Questions)
- [ ] Manual test: full check flow on Android simulator

**Exit criteria:** A tester can install the app, sign up, check an email/text/URL, see the Three Questions result, browse trusted sites, and update settings — end-to-end, no crashes, no silent failures.

---

## Milestone 3 — Subscription Infrastructure

**Goal:** The app can accept payment for Legacy subscriptions. Premium routes are gated. Gift subscriptions can be purchased.

**This milestone before Legacy because:** we need the gate in place before building what goes behind it. The Legacy UI will always show an "Upgrade" prompt for free users from day one.

### 3.1 — Database

**Migration `006_subscriptions.sql`:**
```sql
ALTER TABLE users
  ADD COLUMN subscription_tier    VARCHAR(20) DEFAULT 'free'
                                  CHECK (subscription_tier IN ('free', 'premium')),
  ADD COLUMN subscription_expires_at TIMESTAMPTZ,
  ADD COLUMN revenuecat_user_id   VARCHAR(255),
  ADD COLUMN stripe_customer_id   VARCHAR(255);

CREATE TABLE gift_codes (
  id          SERIAL PRIMARY KEY,
  code        VARCHAR(32) NOT NULL UNIQUE,
  duration_months INT NOT NULL DEFAULT 12,
  purchased_by_email VARCHAR(255),
  redeemed_by_user_id VARCHAR(255) REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  redeemed_at TIMESTAMPTZ,
  stripe_payment_intent_id VARCHAR(255)
);

CREATE INDEX idx_gift_codes_code ON gift_codes(code);
```

### 3.2 — RevenueCat Setup

RevenueCat is the industry standard for cross-platform mobile subscriptions. It abstracts iOS App Store and Google Play billing, handles entitlement state, and webhooks to the server.

**Configuration:**
- Create RevenueCat project and add iOS + Android apps
- Create `com.seniorprotect.legacy.monthly` ($7.99/mo) and `com.seniorprotect.legacy.yearly` ($59.99/yr) products in App Store Connect and Play Console
- Add products to RevenueCat as "Legacy" entitlement

**Server (`server/src/services/subscription/`):**
```
subscriptionService.ts       — check/update subscription tier
revenueCatWebhook.ts        — handle RC webhook events
giftCodeService.ts          — generate + redeem gift codes
stripeService.ts            — Stripe for web/gift purchases
```

```typescript
// server/src/routes/subscription.ts
POST /api/v1/subscription/webhook          — RevenueCat webhook (no auth, HMAC verified)
GET  /api/v1/subscription/status           — current tier + expiry (requireAuth)
POST /api/v1/subscription/gift/create      — create gift code via Stripe (no auth, web)
POST /api/v1/subscription/gift/redeem      — redeem code (requireAuth)
POST /api/v1/subscription/restore          — sync RC entitlement to server (requireAuth)
```

**RevenueCat webhook events to handle:**
- `INITIAL_PURCHASE` → set `subscription_tier = 'premium'`, set expiry
- `RENEWAL` → extend expiry
- `CANCELLATION` → set expiry to end of current period (don't immediately downgrade)
- `EXPIRATION` → set `subscription_tier = 'free'`
- `REFUND` → immediately downgrade

### 3.3 — Premium Middleware

```typescript
// server/src/middleware/requirePremium.ts
export async function requirePremium(req: Request, res: Response, next: NextFunction) {
  const user = await getUserFromDb(req.userId!);
  if (user.subscription_tier !== 'premium' || 
      (user.subscription_expires_at && user.subscription_expires_at < new Date())) {
    return res.status(402).json({ 
      error: 'Premium subscription required',
      upgradeUrl: 'https://seniorprotect.app/upgrade'
    });
  }
  next();
}
```

Apply to all `/api/v1/legacy/*` routes.

### 3.4 — App Integration

**`app/contexts/SubscriptionContext.tsx`:**
```typescript
// Wraps RevenueCat SDK + syncs with server
// Exposes: { tier, isPremium, isLoading, purchaseMonthly, purchaseYearly, restore }
```

Install: `npm install react-native-purchases --legacy-peer-deps`

**Upgrade screen (`app/app/upgrade.tsx`):**
- Full-screen, emotional copywriting: *"Your stories deserve to be preserved."*
- Two options: Monthly ($7.99) and Annual ($59.99, "Best Value" badge)
- "Gift to someone you love" link
- "Restore Purchases" button
- Feature list: voice responses, AI synthesis, family sharing, etc.

**Upgrade prompt component (`app/components/UpgradePrompt.tsx`):**
- Shown inline when free user taps the My Story tab
- Not a modal — a full-screen overlay with clear exit
- "Start Free Trial" if offering trial, otherwise "Upgrade"

### 3.5 — Gift Subscription Web Page

A minimal web page at `seniorprotect.app/gift` (or Render-hosted):
- "Give Legacy" heading, emotional copy
- Recipient name + email (optional — code can also be sent to buyer to give personally)
- Stripe payment form
- After payment: email buyer the gift code, display on screen

This can be a single Express route returning HTML (no React needed for MVP).

### Tasks

- [ ] Create Stripe account, create Legacy products (monthly + yearly)
- [ ] Create RevenueCat account, configure products
- [ ] Create App Store Connect subscriptions
- [ ] Create Google Play subscriptions
- [ ] Apply migration `006_subscriptions.sql`
- [ ] Implement `subscriptionService.ts`
- [ ] Implement RevenueCat webhook handler (with HMAC verification)
- [ ] Implement gift code generation + redemption
- [ ] Create `requirePremium` middleware
- [ ] Apply `requirePremium` to all future Legacy routes
- [ ] Install `react-native-purchases` in app
- [ ] Create `SubscriptionContext.tsx`
- [ ] Create Upgrade screen and Upgrade prompt component
- [ ] Create gift subscription web page (Stripe-hosted or custom Express route)
- [ ] Test: purchase → webhook → server upgrades user → app shows premium
- [ ] Test: cancellation → expiry → user downgraded

**Exit criteria:** A test user can purchase a Legacy subscription via iOS, the server is notified via webhook, the user's `subscription_tier` becomes `premium`, and the My Story tab becomes accessible.

---

## Milestone 4 — Legacy Foundation

**Goal:** The My Story experience works with text responses and spoken questions. A premium user can answer their first memory prompt and see it saved. The question bank is fully seeded.

### 4.1 — Database

**Migration `005_legacy.sql`** (numbered 005 but applied after 006 — OK, migrations are sequential):
```sql
ALTER TABLE users ADD COLUMN voice_settings JSONB;

CREATE TABLE legacy_questions (
  id                SERIAL PRIMARY KEY,
  category          VARCHAR(50) NOT NULL,
  question_text     TEXT NOT NULL,
  audio_asset_path  TEXT,
  voice_only        BOOLEAN DEFAULT FALSE,
  follow_up_hints   TEXT[],
  emotional_weight  SMALLINT DEFAULT 1 CHECK (emotional_weight BETWEEN 1 AND 3),
  estimated_minutes SMALLINT DEFAULT 3,
  tags              TEXT[],
  served_after_count SMALLINT DEFAULT 0,
  is_active         BOOLEAN DEFAULT TRUE,
  display_order     INT NOT NULL UNIQUE
);

CREATE TABLE legacy_sessions (
  id                   SERIAL PRIMARY KEY,
  user_id              VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  questions_answered   INT DEFAULT 0,
  personality_profile  JSONB,
  profile_generated_at TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id)     -- one active session per user
);

CREATE TABLE legacy_responses (
  id                        SERIAL PRIMARY KEY,
  user_id                   VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id               INT NOT NULL REFERENCES legacy_questions(id),
  response_text             TEXT,
  audio_path                TEXT,
  audio_duration_seconds    INT,
  transcription_confidence  FLOAT,
  ai_summary                TEXT,
  key_quotes                TEXT[],
  emotional_tone            VARCHAR(50),
  personality_tags          JSONB,
  is_private                BOOLEAN DEFAULT FALSE,
  responded_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, question_id)
);

CREATE TABLE legacy_share_tokens (
  id         SERIAL PRIMARY KEY,
  user_id    VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token      VARCHAR(64) NOT NULL UNIQUE,
  label      VARCHAR(100),
  expires_at TIMESTAMPTZ,
  view_count INT DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_legacy_responses_user ON legacy_responses(user_id, responded_at DESC);
CREATE INDEX idx_legacy_sessions_user ON legacy_sessions(user_id);
```

### 4.2 — Question Bank Seed

**`server/src/db/seeds/legacyQuestions.ts`** — all 100 questions from `07-LEGACY-FEATURE-SPEC.md`.

Seeded via `npm run db:seed` (extend existing seed.ts to call this).

Each question includes:
- `category`, `questionText`, `display_order` (1–100)
- `emotional_weight` (1 for roots/humor, 2 for relationships/work, 3 for legacy/hard times)
- `voice_only` (true for voice-capture questions in Category 7)
- `follow_up_hints` (2–3 per question)
- `served_after_count` (Category 8 questions not served until 20+ answered)
- `tags` (childhood, humor, family, work, etc.)

### 4.3 — Legacy Server Routes

**`server/src/routes/legacy.ts`:**

```typescript
// All routes require requireAuth + requirePremium
GET    /api/v1/legacy/question/today
  // Returns next unanswered question in display_order, with audio_asset_path
  // Respects served_after_count: don't serve Q89+ until 20 answered
  // Returns null if all questions answered (show "You've told your full story" screen)

GET    /api/v1/legacy/questions
  // All questions, grouped by category, with answered flag per user
  // query: ?category=roots&answered=false

GET    /api/v1/legacy/responses
  // User's answered questions with full response data
  // query: ?limit=20&offset=0&category=roots

POST   /api/v1/legacy/responses
  // Body: { questionId, responseText?, audioPath?, audioDurationSeconds? }
  // Creates/upserts response (UNIQUE on user_id + question_id)
  // Increments legacy_sessions.questions_answered
  // Triggers AI analysis if responseText length >= 50 words (async, don't await)

PUT    /api/v1/legacy/responses/:id
  // Update response text or privacy flag
  // Only user's own responses

DELETE /api/v1/legacy/responses/:id
  // Soft delete (or hard — user expects it gone)
  // Decrement session count

GET    /api/v1/legacy/profile
  // Returns personality_profile JSONB from legacy_sessions
  // Returns null if not yet generated (< 10 responses)

POST   /api/v1/legacy/profile/generate
  // Trigger immediate re-synthesis (rate limited: once per 24h)
  // Runs async, returns 202 Accepted

POST   /api/v1/legacy/share
  // Body: { label?, expiresInDays? }
  // Returns { token, shareUrl }

GET    /api/v1/legacy/share/:token
  // NO auth required — public family view
  // Returns: { displayName, responses (non-private), profile }
  // Increments view_count

DELETE /api/v1/legacy/share/:id
  // Revoke share token (requireAuth, own token only)
```

**`server/src/services/legacy/questionService.ts`:**
```typescript
// getNextQuestion(userId): selects lowest display_order unanswered question
// Applies served_after_count gate: check legacy_sessions.questions_answered
// Avoids emotional_weight: 3 on consecutive days (check responded_at of previous)
```

### 4.4 — TTS for Questions (Static Assets)

**`server/scripts/generateQuestionAudio.ts`** — run once at setup:
```typescript
// Reads all legacy_questions from DB
// For each: calls OpenAI TTS API (tts-1-hd, voice: nova, speed: 0.9)
// Saves to server/public/audio/questions/{id}.mp3
// Updates legacy_questions.audio_asset_path
// Costs: ~$0.75 total for 100 questions
```

Add to `package.json` scripts:
```json
"generate:audio": "npx tsx server/scripts/generateQuestionAudio.ts"
```

Serve static audio files:
```typescript
// server/src/index.ts
import { fileURLToPath } from 'url';
import path from 'path';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use('/audio', express.static(path.join(__dirname, '../public/audio')));
```

### 4.5 — Shared Types for Legacy

Add to `shared/src/types.ts` (full set from spec):
```typescript
export enum LegacyCategory { ... }
export interface LegacyQuestion { ... }
export interface LegacyResponse { ... }
export interface PersonalityProfile { ... }
export interface VoiceSettings { ... }
```

Add to `shared/src/validation.ts`:
```typescript
export const createLegacyResponseSchema = z.object({
  questionId: z.number().int().positive(),
  responseText: z.string().max(10000).optional(),
  audioPath: z.string().optional(),
  audioDurationSeconds: z.number().int().positive().max(600).optional(),
}).refine(data => data.responseText || data.audioPath, {
  message: 'Either responseText or audioPath is required'
});
```

### 4.6 — App: My Story Tab

**`app/app/(tabs)/legacy.tsx`** — the tab entry point:
- For free users: full-screen upgrade prompt (not a modal — they're on the tab)
- For premium users: daily question card at top + recent memories below

Daily question card:
```
┌──────────────────────────────────┐
│  Today's Question                │
│  🔊 [question text — 22pt]       │
│  [Tap to hear it]                │
│                                  │
│  [Answer This Question — BigButton] │
└──────────────────────────────────┘
```

Recent memories: flat list, most recent first. Each card shows question (italic, small), AI summary or first 100 chars of text, date.

**`app/app/legacy/question.tsx`** — daily question + response flow:
- Full screen, distraction-free
- Question text (28pt, centered)
- Tap-to-hear button (calls audio asset URL)
- Two response buttons: 🎤 Speak Your Answer | ✍️ Write Instead
- Write mode: single large TextInput, full keyboard
- Skip button (bottom, small, no emphasis)
- "Not today" leaves with no confirmation dialog

**`app/app/legacy/browse.tsx`** — browse all questions:
- Category list (accordion or tabs)
- Each question shows: question text, answered badge, emotional weight indicator (dot)
- Tap any question to answer it directly

**`app/app/legacy/response.tsx`** — single memory view:
- Question text
- Response (full text or play button for audio)
- AI summary (italic, small — "A memory about Sunday cooking with family")
- Date
- Privacy toggle
- Edit / Delete buttons

**`app/lib/api.ts`** — add legacy methods:
```typescript
getLegacyTodayQuestion(): Promise<LegacyQuestion | null>
getLegacyQuestions(params?: { category?: string; answered?: boolean }): Promise<LegacyQuestion[]>
getLegacyResponses(params?: { limit?: number; offset?: number }): Promise<LegacyResponse[]>
createLegacyResponse(data: CreateLegacyResponseInput): Promise<LegacyResponse>
updateLegacyResponse(id: number, data: Partial<LegacyResponse>): Promise<LegacyResponse>
deleteLegacyResponse(id: number): Promise<void>
getLegacyProfile(): Promise<PersonalityProfile | null>
generateLegacyProfile(): Promise<void>
createShareToken(data: { label?: string; expiresInDays?: number }): Promise<ShareToken>
getShareTokens(): Promise<ShareToken[]>
deleteShareToken(id: number): Promise<void>
```

### 4.7 — Voice Player Component (TTS Playback)

**`app/components/voice/VoicePlayer.tsx`:**
```typescript
interface VoicePlayerProps {
  audioUri: string;           // URL to pre-generated question audio
  autoPlay?: boolean;
  onComplete?: () => void;
  showControls?: boolean;     // show play/pause/speed or just a play button
}
```

Uses `expo-av` (`Audio.Sound`). Controls: play/pause, speed toggle (0.75/1.0/1.25). Large touch targets.

**`app/contexts/VoiceContext.tsx`:**
```typescript
// Manages: current TTS playback, voice settings, STT state
// Prevents simultaneous audio (stops current before starting new)
// Exposes: play(uri), stop(), settings, updateSettings
```

### 4.8 — Voice Settings in App

**`app/app/(tabs)/settings/voice.tsx`** or add section to existing settings:
- Voice On/Off master toggle
- Voice choice: three audio samples to try (nova/shimmer/onyx)
- Speed: slider or three buttons
- Auto-play questions: toggle
- Only visible for premium users

### Tasks

- [ ] Apply migration `005_legacy.sql` (renumber if needed to stay sequential)
- [ ] Apply migration `006_subscriptions.sql`
- [ ] Seed 100 questions (`server/src/db/seeds/legacyQuestions.ts`)
- [ ] Implement `server/src/services/legacy/questionService.ts`
- [ ] Implement all routes in `server/src/routes/legacy.ts`
- [ ] Mount legacy routes with `requireAuth + requirePremium` in `index.ts`
- [ ] Run `server/scripts/generateQuestionAudio.ts` → 100 audio files in `public/audio/questions/`
- [ ] Add legacy types and validation to shared workspace
- [ ] Rebuild shared: `npm run build:shared`
- [ ] Create `app/app/(tabs)/legacy.tsx`
- [ ] Create `app/app/legacy/question.tsx` (text response flow)
- [ ] Create `app/app/legacy/browse.tsx`
- [ ] Create `app/app/legacy/response.tsx`
- [ ] Create `app/components/voice/VoicePlayer.tsx`
- [ ] Create `app/contexts/VoiceContext.tsx`
- [ ] Add legacy API methods to `app/lib/api.ts`
- [ ] Add My Story to tab layout (5th tab — `legacy.tsx`)
- [ ] Add voice settings section to settings screen
- [ ] Unit tests: questionService (don't serve voice-only to text users, respect served_after_count)
- [ ] Integration tests: POST /legacy/responses, GET /legacy/question/today
- [ ] Manual test: premium user answers first question, sees it in My Story

**Exit criteria:** A premium user opens the My Story tab, sees today's question, taps to hear it spoken, types a response, saves it, and sees it appear in their story list.

---

## Milestone 5 — Voice Input (STT + Audio Storage)

**Goal:** Seniors can speak their memories. Audio is stored durably. Voice-only Category 7 questions are activated.

### 5.1 — Audio Storage (Cloudflare R2)

**Why R2 over S3:** S3-compatible API (no code change), $0.015/GB storage vs $0.023, $0/GB egress vs $0.09. For audio files that get played by family members repeatedly, egress cost matters.

**Setup:**
- Create Cloudflare account, create R2 bucket `seniorprotect-audio`
- Get: `CLOUDFLARE_R2_ACCOUNT_ID`, `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_R2_BUCKET`, `CLOUDFLARE_R2_PUBLIC_URL`

**`server/src/services/voice/audioStorage.ts`:**
```typescript
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
// R2 is S3-compatible; just set the endpoint to Cloudflare's

const r2 = new S3Client({
  region: 'auto',
  endpoint: `https://${CLOUDFLARE_R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId, secretAccessKey }
});

// Key naming: legacy/{userId}/{questionId}/{timestamp}.m4a
export async function uploadAudio(buffer: Buffer, key: string): Promise<string>
export async function getAudioUrl(key: string): Promise<string>  // signed URL, 24h expiry
export async function deleteAudio(key: string): Promise<void>
```

Install: `npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner`

### 5.2 — STT Service (Whisper)

**`server/src/services/voice/sttService.ts`:**
```typescript
import OpenAI from 'openai';

// POST /api/v1/voice/transcribe
// Accepts: multipart/form-data with 'audio' file
// Returns: { transcript, confidence, durationSeconds }
// Max size: 10MB
// Supported formats: m4a, mp3, wav, webm

export async function transcribeAudio(audioBuffer: Buffer, mimeType: string): Promise<TranscriptionResult> {
  const file = new File([audioBuffer], 'audio.m4a', { type: mimeType });
  const response = await openai.audio.transcriptions.create({
    file,
    model: 'whisper-1',
    response_format: 'verbose_json',  // includes word-level timing + confidence
    language: 'en',
  });
  return {
    transcript: response.text,
    confidence: averageWordConfidence(response.words),
    durationSeconds: response.duration
  };
}
```

### 5.3 — TTS Service (on-demand)

**`server/src/services/voice/ttsService.ts`:**
```typescript
// Generates TTS for dynamic content (check results, summaries, alerts)
// Caches by content hash (Redis, 24h TTL)
// Returns: audio buffer or presigned R2 URL

export async function generateSpeech(text: string, options?: { 
  voice?: 'nova' | 'shimmer' | 'onyx';
  speed?: number;
}): Promise<string>  // returns URL to audio file
```

### 5.4 — Voice Routes

**`server/src/routes/voice.ts`:**
```typescript
// Multer for multipart audio upload
import multer from 'multer';
const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }  // 10MB
});

POST /api/v1/voice/transcribe      — requireAuth, upload.single('audio')
  // 1. Upload audio to R2 (temp key)
  // 2. Call Whisper API
  // 3. Return { transcript, confidence, audioPath }
  // audioPath is the R2 key — caller (legacy response POST) passes it back

POST /api/v1/voice/speak           — requirePremium
  // Body: { text, voice?, speed? }
  // Returns { audioUrl } — presigned R2 URL or cached

GET  /api/v1/voice/settings        — requireAuth
PUT  /api/v1/voice/settings        — requireAuth
  // Updates voice_settings JSONB in users table
```

Install: `npm install multer openai @types/multer`

### 5.5 — App: Voice Recorder Component

**`app/components/voice/VoiceRecorder.tsx`:**
```typescript
interface VoiceRecorderProps {
  onComplete: (audioUri: string, durationSeconds: number) => void;
  onCancel: () => void;
  silenceTimeoutSeconds?: number;  // default 3
  maxDurationSeconds?: number;     // default 600 (10 min)
}
```

Uses `expo-av`:
```typescript
const recording = new Audio.Recording();
await recording.prepareToRecordAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
await recording.startAsync();
// ... silence detection via metering
// ... on stop:
const uri = recording.getURI();
// Upload to server via FormData
```

UI states:
1. **Ready** — large mic button with label "Tap to begin"
2. **Recording** — pulsing red dot, "Recording... tap to stop", waveform animation, elapsed time
3. **Processing** — spinner, "Writing it down..."
4. **Done** — transcript preview, play button to review, confirm/re-record buttons

Silence detection (metering):
```typescript
recording.setOnRecordingStatusUpdate(status => {
  if (status.metering && status.metering < -50) {  // dBFS threshold
    silenceStartTime = silenceStartTime || Date.now();
    if (Date.now() - silenceStartTime > silenceTimeout * 1000) {
      stopRecording();
    }
  } else {
    silenceStartTime = null;
  }
});
```

### 5.6 — Audio Response Flow (App)

**`app/app/legacy/question.tsx`** — update to support voice:

When user taps "🎤 Speak Your Answer":
1. Request microphone permission (`Audio.requestPermissionsAsync()`)
2. Show `VoiceRecorder` component full-screen
3. On complete: upload audio to `POST /api/v1/voice/transcribe`
4. Show transcript for review ("Here's what I heard...") — editable TextInput
5. "Save This Memory" → `POST /api/v1/legacy/responses` with `{ questionId, responseText: transcript, audioPath, audioDurationSeconds }`
6. "Re-record" → restart VoiceRecorder

### 5.7 — Audio Playback in Response View

**`app/app/legacy/response.tsx`** — update:
- If `audioPath` exists: show play button
- Fetch presigned URL: `GET /api/v1/voice/audio/:path`
- Play via `expo-av` Audio

Add route: `GET /api/v1/voice/audio/:key` → returns presigned R2 URL (1 hour expiry)

### 5.8 — Companion Mode

**`app/app/legacy/companion.tsx`:**
- Full-screen, no tab bar, no nav header
- Three elements: question text (28pt), play button (80px), mic button (140px)
- App speaks question automatically on open (if `autoPlayQuestions` setting is on)
- After question plays: mic opens automatically (if `autoStartListening` is on)
- Or: big "TAP TO ANSWER" button

Activated by: long-press on My Story tab icon, or setting toggle.

### Tasks

- [ ] Create Cloudflare R2 bucket, get credentials
- [ ] Add R2 env vars to `env.ts` and Render dashboard
- [ ] Implement `audioStorage.ts` (R2 wrapper using S3 SDK)
- [ ] Implement `sttService.ts` (Whisper)
- [ ] Implement `ttsService.ts` (OpenAI TTS, on-demand with R2 caching)
- [ ] Create `server/src/routes/voice.ts` with all 5 routes
- [ ] Install `multer`, `openai`, `@aws-sdk/client-s3`
- [ ] Create `app/components/voice/VoiceRecorder.tsx`
- [ ] Request microphone permission in app startup flow
- [ ] Update `legacy/question.tsx` to support voice response flow
- [ ] Update `legacy/response.tsx` to play audio
- [ ] Create `app/app/legacy/companion.tsx`
- [ ] Add voice response upload to `api.ts`
- [ ] Activate voice-only Category 7 questions (now that STT works)
- [ ] Test: full voice response flow — speak → transcribe → review → save → playback
- [ ] Test: silence detection stops recording after 3s
- [ ] Test: 10MB file size limit enforced
- [ ] Test: 10-minute max duration enforced

**Exit criteria:** A premium user taps "Speak Your Answer," speaks for 60 seconds, sees their words transcribed, saves the memory, and can play back the audio later. Voice-only questions appear in Category 7.

---

## Milestone 6 — AI Synthesis

**Goal:** Claude analyzes each response for themes and quotes. After 10 responses, a personality profile is generated. After 50+, "My Story" narrative can be generated on demand.

### 6.1 — Response Analyzer (Claude Haiku)

**`server/src/services/legacy/responseAnalyzer.ts`:**
```typescript
import Anthropic from '@anthropic-ai/sdk';

// Triggered: async, after POST /api/v1/legacy/responses, if transcript >= 50 words
// NOT awaited — fire and forget; updates DB when done

export async function analyzeResponse(responseId: number, question: string, text: string) {
  const client = new Anthropic();
  
  const message = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 500,
    messages: [{
      role: 'user',
      content: `You are helping preserve a senior's personal memory for their family.
      
Question asked: "${question}"

Their response: "${text}"

Extract the following as JSON:
{
  "summary": "1-2 warm sentences capturing the essence of this memory",
  "keyQuotes": ["notable phrase 1", "notable phrase 2"],  // max 3, exact words from their response
  "emotionalTone": "one of: nostalgic, proud, humorous, tender, wistful, grateful, reflective, joyful",
  "personalityTags": ["trait1", "trait2"]  // e.g. "storyteller", "family-centered", "hard worker"
}

Return only valid JSON.`
    }]
  });
  
  const analysis = JSON.parse(message.content[0].text);
  
  await pool.query(
    `UPDATE legacy_responses SET ai_summary=$1, key_quotes=$2, emotional_tone=$3, personality_tags=$4 WHERE id=$5`,
    [analysis.summary, analysis.keyQuotes, analysis.emotionalTone, JSON.stringify(analysis.personalityTags), responseId]
  );
}
```

Queue trigger in response POST route:
```typescript
// Fire and forget — don't block the response
if (responseText && responseText.split(' ').length >= 50) {
  setImmediate(() => analyzeResponse(newResponse.id, question.questionText, responseText).catch(console.error));
}
```

### 6.2 — Profile Synthesizer (Claude Sonnet)

**`server/src/services/legacy/profileSynthesizer.ts`:**

Triggered at response milestones (10, 25, 50, 100) and on-demand via `POST /api/v1/legacy/profile/generate`.

```typescript
export async function synthesizeProfile(userId: string): Promise<PersonalityProfile> {
  // Fetch all responses with question context
  const responses = await pool.query(
    `SELECT lr.response_text, lr.emotional_tone, lr.personality_tags, lr.key_quotes,
            lq.question_text, lq.category
     FROM legacy_responses lr
     JOIN legacy_questions lq ON lq.id = lr.question_id
     WHERE lr.user_id = $1 AND lr.response_text IS NOT NULL
     ORDER BY lr.responded_at ASC`, [userId]
  );
  
  // Build context for Claude: question + response pairs, organized by category
  const context = formatResponsesForSynthesis(responses.rows);
  
  const client = new Anthropic();
  const message = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 2000,
    messages: [{
      role: 'user',
      content: `You are creating a personality profile of a senior person from their recorded memories.

Here are their responses to interview questions, organized by theme:
${context}

Create a warm, accurate personality profile as JSON:
{
  "coreValues": ["value1", "value2", "value3"],
  "communicationStyle": "short description, e.g. 'warm storyteller with dry humor'",
  "emotionalTone": "overall tone across their stories",
  "wisdomThemes": ["recurring lesson or belief"],
  "speechPatterns": ["phrase or pattern unique to them"],
  "personalityTraits": { "openness": 1-10, "conscientiousness": 1-10, "extraversion": 1-10, "agreeableness": 1-10, "resilience": 1-10 },
  "uniqueCharacteristics": ["what makes this person distinctive"],
  "narrativeSummary": "2-3 warm paragraph summary of who this person is"
}`
    }]
  });
  
  const profile = JSON.parse(message.content[0].text);
  profile.generatedAt = new Date().toISOString();
  profile.responseCount = responses.rows.length;
  
  await pool.query(
    `UPDATE legacy_sessions SET personality_profile=$1, profile_generated_at=NOW() WHERE user_id=$2`,
    [JSON.stringify(profile), userId]
  );
  
  return profile;
}
```

**Milestone trigger** in response POST route:
```typescript
const milestones = [10, 25, 50, 100];
if (milestones.includes(updatedCount)) {
  setImmediate(() => synthesizeProfile(userId).catch(console.error));
}
```

Rate limit profile generation: check `profile_generated_at` — if within 24h, return 429.

### 6.3 — Narrative Generator (Claude Sonnet)

**`server/src/services/legacy/narrativeGenerator.ts`:**

On-demand via `POST /api/v1/legacy/narrative`. Requires 25+ responses. Cached: regenerate at most once per week.

```typescript
// Returns: { narrative: string, generatedAt: string }
// narrative: 800-1500 words organized by life chapter:
// Roots → Coming of Age → Love & Family → Life's Work → Hard Times → Joy → Wisdom → Legacy
// Written in first person ("I grew up in...") or third person ("Dorothy grew up in...") based on user preference
```

Stored in `legacy_sessions.personality_profile` as `narrativeText` field (not a separate column — extend the JSONB).

### 6.4 — App: Profile Screen

**`app/app/legacy/profile.tsx`:**
- "Your Story, Distilled" heading
- Profile card sections: Core Values (tags), Communication Style (text), Wisdom Themes (list), Speech Patterns (list)
- Personality trait bars (visual representation of the 5 traits)
- "Hear this read aloud" button — TTS of `narrativeSummary`
- "Generate My Story" button (enabled at 25+ responses) → shows full narrative
- Full narrative has "Hear My Story" button — TTS of the 800-1500 word narrative

### 6.5 — AI Summaries on Memory Cards

Update `app/app/(tabs)/legacy.tsx` memory list:
- Each card shows the AI summary (`ai_summary`) in italic below the question text
- If no summary yet (< 50 words or AI not run yet): show first 80 chars of response text
- Emotional tone badge (small, color-coded): nostalgic (blue) / proud (gold) / humorous (green) / etc.

### 6.6 — "Hear It Back"

In `legacy/response.tsx`, after viewing a memory:
- "Hear this memory read back" button
- If audio exists: plays the raw audio recording
- If text only: calls `POST /api/v1/voice/speak` with the response text → plays TTS
- Auto-generates TTS the first time, caches result to R2

### Tasks

- [ ] Install `@anthropic-ai/sdk` in server
- [ ] Add `ANTHROPIC_API_KEY` to env.ts and Render
- [ ] Implement `responseAnalyzer.ts` (Claude Haiku)
- [ ] Wire analyzer into `POST /api/v1/legacy/responses` (fire-and-forget)
- [ ] Implement `profileSynthesizer.ts` (Claude Sonnet)
- [ ] Wire synthesizer milestone trigger into response POST
- [ ] Implement `narrativeGenerator.ts` and `POST /api/v1/legacy/narrative` route
- [ ] Add rate limiting on profile generation (24h, narrative 7d)
- [ ] Create `app/app/legacy/profile.tsx`
- [ ] Add AI summaries and emotional tone badges to memory list
- [ ] Implement "Hear It Back" in `legacy/response.tsx`
- [ ] Unit tests: mock Anthropic API, test analysis extraction, profile synthesis
- [ ] Integration test: end-to-end from response creation → analysis trigger → profile update
- [ ] Cost monitoring: log Anthropic API calls to track spending

**Exit criteria:** After answering 10+ questions, a user can view their personality profile. Each memory card shows an AI-generated summary. "Hear It Back" plays the response aloud.

---

## Milestone 7 — Voice for Protection

**Goal:** The protection features speak. Seniors can describe suspicious content aloud, and check results are narrated back to them.

### 7.1 — Spoken Check Input

**`app/components/voice/VoiceInput.tsx`:**
```typescript
// Shorter version of VoiceRecorder for inputs (not memories)
// Max duration: 60 seconds
// No waveform — just a mic icon with pulse
// On complete: calls transcribe, returns text to parent
interface VoiceInputProps {
  onTranscript: (text: string) => void;
  placeholder?: string;
}
```

**Home screen update (`app/app/(tabs)/index.tsx`):**
Add a mic button alongside the "Check This" section:
```
What would you like me to check?
[Type here...] [🎤]
[Check Email] [Check Text] [Check Link]
```

When mic tapped:
1. Show VoiceInput overlay
2. App speaks: *"What would you like me to check?"*
3. Senior speaks (e.g., "Someone texted me saying my bank account is frozen")
4. Transcribed text appears in input field
5. App automatically detects content type (URL → URL check, looks like email → email check, etc.)
6. Or: shows content type selector if ambiguous

### 7.2 — Spoken Check Results

**`server/src/services/voice/checkNarrator.ts`:**
```typescript
// Converts a CheckResult into a conversational spoken script
export function narrateCheckResult(result: CheckResult, userName: string): string {
  const { threeQuestions, threatLevel } = result;
  
  const opener = {
    safe: `Good news, ${userName}. I checked this and it looks safe.`,
    caution: `${userName}, I found a few things worth mentioning about this.`,
    danger: `${userName}, please be careful. I found serious warning signs.`
  }[threatLevel];
  
  return `${opener} Let me answer the Three Questions. 
    Who is this from? ${threeQuestions.whoIsThisFrom}. 
    What do they want? ${threeQuestions.whatDoTheyWant}. 
    Should you trust this? ${threeQuestions.shouldITrust ? 'Yes, this appears legitimate.' : 'No — ' + threeQuestions.explanation}.
    ${threatLevel === 'danger' ? 'I would not respond to this. Would you like me to explain what to do next?' : ''}`;
}
```

**`app/app/check-results.tsx`** — update:
- Add "Hear This Explained" button prominently (above the visual Three Questions)
- On tap: calls `POST /api/v1/voice/speak` with narrated script → plays audio
- For `danger` results: auto-play the spoken result (the severity warrants it)
- Progress: show progress bar while TTS is playing

### 7.3 — Alert Narration

**`app/app/(tabs)/alerts.tsx`** — update:
- Each alert card gets a small speaker icon
- Tap: generates TTS of alert title + short description
- *"A new scam is going around involving fake Medicare calls. Here's what to watch for..."*

**Push notification enhancement:**
When a new danger threat is detected (`POST /api/v1/check/*` returns `danger`):
- Current: sends Resend email
- Add: push notification via Expo Push Notifications
- Notification body: summary text (not audio — OS limitation)
- When user opens the notification: app opens to check results + auto-plays TTS result

Expo push notifications: `expo-notifications` (already available in Expo SDK 54).
Store push token in `users` table: `ADD COLUMN push_token TEXT`.

### 7.4 — Conversational Check Flow (Full)

The full spoken check experience:
```
User taps mic on home screen
App says: "What would you like me to check?"
[User speaks: "I got a text saying I won a prize and need to call this number"]
App shows loading indicator + says: "Let me look at that..."
[Analysis runs — ~2 seconds]
App plays narrated result:
  "Dorothy, I found serious warning signs. Who is this from? The text doesn't say who sent it.
   What do they want? They want you to call a phone number and likely provide personal information.
   Should you trust this? No — prize scams that ask you to call a number are very common.
   Please don't call. I've saved this to your alerts."
App returns to home screen.
```

### Tasks

- [ ] Create `app/components/voice/VoiceInput.tsx`
- [ ] Add mic button to home screen check section
- [ ] Implement `checkNarrator.ts` service
- [ ] Add "Hear This Explained" to check results screen
- [ ] Auto-play TTS for danger results
- [ ] Add speaker icon to each alert card in alerts screen
- [ ] Add `push_token` column to users table (migration `007_push_tokens.sql`)
- [ ] Implement Expo push notifications for danger check results
- [ ] Test: speak suspicious content → transcribe → check → hear spoken result
- [ ] Test: tap speaker on alert → hear it narrated

**Exit criteria:** A user can speak a suspicious message, hear a verbal verdict, and tap to hear any alert narrated. Danger results auto-play audio.

---

## Milestone 8 — Family Sharing

**Goal:** Seniors can share their story with family members via a link. Family members can view the story without an account. PDF export works.

### 8.1 — Share Token System (Server)

Already designed in routes — implement `POST /api/v1/legacy/share` and `GET /api/v1/legacy/share/:token`.

Key implementation details:
```typescript
// Token generation: 32 bytes of crypto-random hex
import { randomBytes } from 'crypto';
const token = randomBytes(32).toString('hex');

// Public view query (no auth) — only non-private responses:
SELECT lr.*, lq.question_text, lq.category
FROM legacy_responses lr
JOIN legacy_questions lq ON lq.id = lr.question_id
WHERE lr.user_id = $1 AND lr.is_private = false
ORDER BY lr.responded_at ASC
```

The public view response includes:
- Senior's display name
- Non-private responses (questions + text, but NOT raw audio paths — generate fresh presigned URLs)
- Personality profile (if generated)
- A warm header: *"Dorothy's Story — shared with you by Dorothy herself"*

### 8.2 — Family View (App)

**`app/app/legacy/family-view.tsx`:**
- Accessed via deep link: `seniorprotect://legacy/share/{token}` or `https://seniorprotect.app/share/{token}`
- No login required
- Shows: senior's name, memory count, categories covered, individual memories in chronological order
- Audio playback works (uses presigned URLs)
- "This story was preserved with SeniorProtect" attribution at bottom

Configure Expo deep links in `app.json`:
```json
{
  "scheme": "seniorprotect",
  "intentFilters": [{ "action": "VIEW", "data": [{ "scheme": "https", "host": "seniorprotect.app", "pathPrefix": "/share" }] }]
}
```

Also: the share token URL should work in a browser (web fallback). Add a simple web route to the Express server that returns HTML:
```typescript
// server/src/routes/publicShare.ts
GET /share/:token  → returns rendered HTML page (no auth, no React — just server-side HTML)
```

### 8.3 — PDF Export

**Server:** `POST /api/v1/legacy/export/pdf` (requireAuth + requirePremium)

Use `pdfmake` (pure Node.js, no browser needed):
```typescript
import pdfMake from 'pdfmake/build/pdfmake';
// Layout: Cover page (name + photo if provided), then chapters by category
// Each memory: question (italic), response (normal text), date
// Final page: personality profile summary
// Font: clean serif for readability, 12pt minimum
```

PDF filename: `Dorothy-Johnson-My-Story-2026.pdf`

The PDF is generated, temporarily stored to R2, and a presigned download URL is returned (24h expiry). Don't store permanently — regenerate on demand.

**App:** "Download My Story" button in `legacy/profile.tsx`.

### 8.4 — Family Notification (Email)

When a new memory is added, optionally notify family members who have the share link:
- Share tokens have an optional `notify_email` field
- On new response: send Resend email to that address: *"Dorothy just added a new memory to her story"*
- Include the first 100 chars of the memory + link to view

Migration: `ALTER TABLE legacy_share_tokens ADD COLUMN notify_email VARCHAR(255);`

### Tasks

- [ ] Implement `POST /api/v1/legacy/share` and `GET /api/v1/legacy/share/:token`
- [ ] Generate crypto-random share tokens
- [ ] Implement public share web route (`GET /share/:token`) returning HTML
- [ ] Configure Expo deep links in `app.json`
- [ ] Create `app/app/legacy/family-view.tsx`
- [ ] Create `app/app/legacy/share.tsx` (manage share tokens)
- [ ] Install `pdfmake`
- [ ] Implement PDF generation service
- [ ] `POST /api/v1/legacy/export/pdf` route
- [ ] "Download My Story" button in profile screen
- [ ] Family notification email (Resend) on new response (if `notify_email` set)
- [ ] Test: share link opens family view without account
- [ ] Test: audio plays in family view via presigned URLs
- [ ] Test: PDF generates with all memories formatted correctly
- [ ] Test: deep link from SMS → app → family view

**Exit criteria:** A senior generates a share link, texts it to their daughter, daughter opens it on her phone (no account), reads and hears the memories. PDF downloads and is print-ready.

---

## Milestone 9 — Behavioral Protection

**Goal:** Legacy data enhances scam detection. The app can flag when a suspicious message contradicts what we know about a person.

### 9.1 — Behavioral Profile Extraction

**`server/src/services/legacy/behaviorExtractor.ts`:**

After each profile synthesis, extract behavioral signals:
```typescript
interface BehaviorProfile {
  knownFamilyNames: string[];       // Names mentioned in memories: "Michael", "Sarah"
  knownLocations: string[];         // "Chicago", "the farm in Kentucky"
  typicalRequestPatterns: string[]; // "would ask family for rides" (from responses)
  neverWouldPhrases: string[];      // "would never ask for gift cards" (inferred from values)
  communicationChannels: string[];  // "calls on Sunday", "writes letters"
  financialCaution: string[];       // extracted from wisdom/values responses
}
```

Claude Haiku extracts this from the personality profile:
```typescript
// Prompt: given this personality profile and these memory summaries,
// what are behavioral signals we could use to detect impersonation?
// Return JSON with the BehaviorProfile structure above.
```

Stored in `legacy_sessions.personality_profile` as `behaviorProfile` key.

### 9.2 — Impersonation Risk Signal

**`server/src/services/analysis/impersonationDetector.ts`:**

New signal in the check engine pipeline:
```typescript
export async function detectImpersonationRisk(
  userId: string,
  content: string,
  claimedIdentity?: string  // "Medicare", "your grandson Michael", "Grandma Dorothy"
): Promise<ThreatSignal | null> {
  const behaviorProfile = await getBehaviorProfile(userId);
  if (!behaviorProfile) return null;
  
  // Check 1: Does content claim to be from a known family member?
  const isKnownName = behaviorProfile.knownFamilyNames.some(name => 
    content.toLowerCase().includes(name.toLowerCase())
  );
  
  // Check 2: Does the request contradict known values?
  // (e.g., "send gift cards" contradicts someone who "never trusted anything that wasn't face-to-face")
  // Simple: keyword matching against neverWouldPhrases
  
  // Check 3: Does the communication channel match what's known?
  // (e.g., claiming to be grandson via text when "only ever calls on weekends")
  
  if (isKnownName && hasContradiction) {
    return {
      type: 'IMPERSONATION_RISK',
      severity: 'high',
      description: `This message claims to be from someone named ${claimedName}. Based on your stories, here are questions to verify it's really them: ...`
    };
  }
  
  return null;
}
```

Add to check engine in `engine.ts`: run `detectImpersonationRisk` as parallel signal (requires userId, so must be authenticated check only).

### 9.3 — "Does This Sound Like Them?" UI

When `IMPERSONATION_RISK` signal appears in check results:
- Special card in results screen: *"This message mentions [Michael]. Here are questions only the real Michael would know the answers to..."*
- Questions generated from behavioral profile: places mentioned in stories, specific family memories
- Not biometric — knowledge-based verification using the senior's own stories

### 9.4 — Family Contact Profiles (Optional, Phase 2)

Future: family members can optionally create mini-profiles of themselves (through the family view interface) — their communication style, typical requests, channel preferences. This enriches the behavioral database without requiring the senior to answer questions about each person.

Not in scope for v1. Mark as roadmap item.

### Tasks

- [ ] Implement `behaviorExtractor.ts`
- [ ] Run extraction after each profile synthesis
- [ ] Store `behaviorProfile` in `legacy_sessions.personality_profile` JSONB
- [ ] Implement `impersonationDetector.ts`
- [ ] Add `IMPERSONATION_RISK` to shared `ThreatSignal` types
- [ ] Wire detector into check engine (authenticated checks only)
- [ ] Add `IMPERSONATION_RISK` UI card in check results
- [ ] Generate verification questions using Claude Haiku
- [ ] Test: check a message mentioning a known family name → see impersonation card
- [ ] Test: check a message with gift card request from someone with "never trusts gift cards" profile

**Exit criteria:** A message claiming to be from "your grandson Michael" (where Michael appears in the user's stories) triggers the IMPERSONATION_RISK signal with context-specific verification questions.

---

## Milestone 10 — Production Hardening

**Goal:** The app handles failures gracefully, costs are monitored, and performance is acceptable at 1,000 users.

### 10.1 — Error Monitoring (Sentry)

**Server:**
```typescript
npm install @sentry/node
// server/src/utils/sentry.ts
// Initialize before all other middleware
// Capture unhandled errors, slow queries, failed AI calls
```

**App:**
```typescript
npm install @sentry/react-native
// Wrap root layout with Sentry
// Capture crashes, API errors, failed recordings
```

Alert thresholds:
- Server error rate > 1% → Slack alert
- Whisper transcription failures > 5% → email alert
- Claude API errors → email + fallback message
- R2 upload failures → retry 3x then alert

### 10.2 — Performance

**Voice route rate limits:**
```typescript
// Whisper transcriptions: expensive + slow
const transcribeLimit = rateLimit({ windowMs: 60000, max: 5, keyGenerator: req => req.userId });
// TTS generation: cheap but can be abused  
const ttsLimit = rateLimit({ windowMs: 60000, max: 20, keyGenerator: req => req.userId });
```

**Redis caching additions:**
- Legacy question list: cache by userId (invalidate on new response), TTL 1h
- Personality profile: cache by userId, TTL 1h (invalidate on synthesis)
- User statistics: cache 15 min

**Database:**
- Add `EXPLAIN ANALYZE` to slow queries in test suite
- Ensure indexes cover all common patterns (see migration index statements above)
- Connection pool: confirm max 20 connections is sufficient for Render.com free tier (10 max → may need paid plan)

**Audio delivery:**
- Cloudflare R2 serves audio directly — no Express proxy
- Presigned URLs with 1h expiry for user's own audio
- 24h expiry for family share view (acceptable — family doesn't change)

### 10.3 — Graceful Degradation

Define what happens when each external service is unavailable:

| Service Down | Fallback |
|---|---|
| Whisper API | "Voice not available — please type your answer" |
| OpenAI TTS | "Audio not available — read the question below" |
| Claude (Haiku) | Store response, mark pending analysis, retry with exponential backoff |
| Claude (Sonnet) | Profile synthesis queued for retry next hour |
| R2 (audio storage) | "Audio couldn't be saved — your words have been saved as text" |
| Render PostgreSQL | Health check fails → Render auto-restarts |
| Clerk | App shows "Sign in again" — all routes return 401 |

### 10.4 — GDPR/CCPA Compliance

`DELETE /api/v1/user/account` must:
1. Delete all legacy_responses (cascade handles this)
2. Delete all audio files from R2 (`legacy/{userId}/` prefix)
3. Delete Clerk account (`clerkClient.users.deleteUser(userId)`)
4. Delete local DB record (cascade handles the rest)

Add to privacy policy: what we collect, behavioral analysis disclosure, right to deletion.

### 10.5 — Health Monitoring

Update `GET /health` to return service status:
```json
{
  "status": "ok",
  "services": {
    "database": "ok",
    "redis": "ok",
    "openai": "ok",
    "anthropic": "ok",
    "r2": "ok"
  },
  "version": "2.1.0"
}
```

Add BetterStack or Render's built-in health checks with 30-second ping.

### Tasks

- [ ] Install and configure Sentry (server + app)
- [ ] Add voice route rate limits
- [ ] Add Redis caching to legacy question list and profile
- [ ] Review and add missing database indexes
- [ ] Audit Render.com PostgreSQL connection limits
- [ ] Implement all graceful degradation fallbacks (especially Whisper + Claude)
- [ ] Implement full account deletion (DB + R2 + Clerk)
- [ ] Update `GET /health` with service checks
- [ ] Set up BetterStack uptime monitoring
- [ ] Load test: simulate 100 concurrent check requests
- [ ] Load test: simulate 10 concurrent Whisper transcriptions
- [ ] Review Anthropic + OpenAI API spend vs. subscription revenue math
- [ ] Write privacy policy covering behavioral analysis

**Exit criteria:** The app handles the failure of any single external service without crashing. Sentry captures all server errors. Health endpoint accurately reflects service status.

---

## Milestone 11 — App Store Launch

**Goal:** App Store and Google Play submission. TestFlight beta complete. Marketing assets ready.

### 11.1 — EAS Production Build

`app/eas.json` is already configured. Pre-submission checklist:

**iOS:**
- [ ] App Store Connect: app record exists, bundle ID `net.servicevision.seniorprotect`
- [ ] Privacy usage strings in `app.json`:
  - `NSMicrophoneUsageDescription`: "SeniorProtect uses your microphone to record your memories in the Legacy feature."
  - `NSSpeechRecognitionUsageDescription`: "SeniorProtect uses speech recognition to convert your voice memories to text."
- [ ] Age rating: 4+ (no objectionable content)
- [ ] In-app purchase products configured in App Store Connect
- [ ] App Privacy report filled out (data collected: name, email, voice recordings, usage data)
- [ ] Build: `eas build --platform ios --profile production`
- [ ] Submit: `eas submit --platform ios`

**Android:**
- [ ] Google Play Console: app record exists
- [ ] App signing configured
- [ ] In-app subscriptions configured
- [ ] Build: `eas build --platform android --profile production`
- [ ] Submit: `eas submit --platform android`

### 11.2 — TestFlight Beta

Before App Store submission, 4-week TestFlight beta:

**Week 1–2:** Internal testing (5–10 users — seniors 65+ with family tech support)
- Focus: Does the voice work? Does the question flow feel right? Are the questions good?
- Key metrics: completion rate of first question, voice vs. text split, session length

**Week 3–4:** External beta (50 users via TestFlight public link)
- Focus: Subscription conversion, sharing with family, retention after 7 days
- Key metrics: upgrade rate, questions answered per user, share link usage

### 11.3 — App Store Assets

Use `/appstore-prep` skill when ready. Needs:
- App name: "SeniorProtect — Safety & Legacy"
- Subtitle: "Guard your money, preserve your story"
- Screenshots: 6.7" iPhone required (Home, Check, Results, My Story, Voice Recording, Family Share)
- Preview video: 30-second demo of voice legacy flow
- Description (4000 chars): lead with protection, transition to legacy, end with emotional family appeal

### 11.4 — Launch Metrics Dashboard

Define success metrics before launch:
| Metric | Week 1 Target | Month 1 Target |
|---|---|---|
| Downloads | 500 | 2,000 |
| Free→Premium conversion | 5% | 8% |
| Questions answered per user | 3 | 15 |
| Voice response rate | 40% | 55% |
| Family share link created | 20% of premium | 35% of premium |
| 7-day retention | 40% | — |
| 30-day retention | — | 25% |

### Tasks

- [ ] Add all iOS privacy usage strings to `app.json`
- [ ] Verify in-app purchase products in App Store Connect
- [ ] Run `eas build --platform ios --profile production`
- [ ] Distribute to TestFlight (internal, 10 users)
- [ ] Fix all issues from internal beta
- [ ] Distribute to TestFlight (external, 50 users)
- [ ] Fix all issues from external beta
- [ ] Create App Store screenshots and preview video
- [ ] Write App Store description
- [ ] Submit to App Store for review
- [ ] Submit to Google Play for review
- [ ] Set up analytics (Mixpanel or PostHog — privacy-respecting)
- [ ] Configure launch metrics dashboard

---

## Cross-Cutting Concerns

These apply to every milestone, not just one.

### Accessibility (Every Screen)
- Minimum 18pt text; 28pt for questions; 22pt for body content
- 60px minimum touch targets; 80px for primary actions; 140px for mic button
- 7:1 contrast ratio — test with iOS/Android accessibility inspector
- VoiceOver/TalkBack compatibility for all interactive elements
- No reliance on color alone for meaning (always add icon or text label)
- `accessibilityLabel` on every interactive element
- `accessibilityHint` on non-obvious actions

### Senior-First UX (Every Flow)
- One thing at a time — one decision per screen
- Skip is always available, never hidden
- Failures are human — "I didn't catch that" not "Error 422"
- Confirmations use the user's name
- Never auto-advance without clear user intent (except after danger alerts)

### Privacy (Every Data Type)
- Never log full email/text content — log content hash only
- Never log voice transcripts in server logs — log response IDs only
- Audio files in R2: private by default, presigned URLs with short expiry
- Behavioral profiles: server-only, never sent to third parties
- Family share tokens: revocable, user-controlled

### Testing Strategy
- **Unit tests**: analysis engine, question service, AI service wrappers (mock Claude)
- **Integration tests**: all API routes against test DB (in-memory or test container)
- **Component tests**: Expo Testing Library for key UI flows
- **Manual E2E**: iOS simulator + physical device for voice flows (emulator doesn't have mic)
- **Accessibility audit**: iOS Accessibility Inspector before each App Store build
- **Load tests**: Locust or k6 for check endpoint and voice transcription concurrency

Target test coverage: 80% server, 60% app (voice components require device testing).

### Deployment & Versioning
- Server: Render.com auto-deploy on `main` branch push
- App: EAS builds triggered manually for Preview and Production profiles
- Database migrations: always forward-only; no down migrations
- Environment: dev (local) → staging (Render preview) → production (Render)
- Semantic versioning: server and app version independently; track in health endpoint

---

## Dependency Map

Some milestones have hard dependencies:

```
M0 (Stabilize)
  └─ M1 (Protection Core)
       └─ M2 (App Foundation)
            ├─ M3 (Subscriptions)
            │    └─ M4 (Legacy Foundation) ─────────────────────────┐
            │         ├─ M5 (Voice Input/STT) ──┐                   │
            │         │    └─ M6 (AI Synthesis) ─┤                  │
            │         │         └─ M9 (Behavioral Protection)       │
            │         └─ M7 (Voice for Protection)                  │
            │              └─ M8 (Family Sharing) ──────────────────┘
            └─ M10 (Production Hardening) [runs parallel with M7–M9]
                   └─ M11 (App Store Launch)
```

M5 and M7 can run in parallel after M4. M8 can start after M4 (doesn't require STT). M10 hardening work (Sentry setup, rate limits, caching) can begin as early as M3 and continues throughout.

---

## Risk Register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| App Store rejection (in-app purchase implementation) | Medium | High | Use RevenueCat exactly; follow App Store guidelines; test with sandbox accounts |
| Whisper accuracy with older voices | Medium | Medium | A/B test with slower speech; add "Try Again" prominently; text always available |
| Claude API cost overrun | Low | Medium | Monitor spend weekly; set hard limits via Anthropic usage caps; haiku for per-response, sonnet only for synthesis |
| R2 audio storage growth | Low | Medium | Monitor monthly; audio is typically 1–5MB per response × 100 questions = 500MB max per user |
| Seniors abandoning voice (too hard) | Medium | Medium | Text is always equal; never hide text option; Companion Mode doesn't require voice |
| Family data privacy concerns | Medium | High | Share tokens are revocable; private flag per response; explicit privacy policy |
| Render.com PostgreSQL connection limits (free tier: 5 connections) | High | Medium | Upgrade to paid Render PostgreSQL immediately before launch |

---

## The Commit Discipline

Each milestone ends with:
1. All new code reviewed for accessibility and senior-first principles
2. No TypeScript `any` left in new code
3. All routes have Zod validation
4. All new screens have loading, error, and empty states
5. Git tag: `v{milestone}.0` (e.g., `v4.0` for Legacy Foundation complete)
6. CLAUDE.md updated if architecture changes
7. This roadmap updated with actual completion date

---

*Roadmap written by: Chris Therriault, April 2026*
*Next review: After Milestone 4 completion*
