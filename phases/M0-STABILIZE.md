# M0 — Audit & Stabilize
**Status:** In Progress  
**Goal:** Clean, type-safe baseline. All 82 tests pass. No silent failures. Accurate shared types consumed by server and app.

---

## What the Audit Found vs. Reality

The roadmap audit overstated several issues. Confirmed actual state after reading every file:

| Claim | Reality |
|-------|---------|
| `sites.ts` POST missing `requireAuth` | Already has it (line 81) |
| `resourcePolling.ts` date comparison bug | Code is correct — uses `Date.now() - lastPolled.getTime()` |
| `req.userId` not typed | Already declared in `auth.ts` `declare global` block (lines 7–13) |
| Need `server/src/types/express.d.ts` | Unnecessary — `auth.ts` already augments Express.Request |
| `localResourceAgent.ts` SQL bug | NOT a bug — migration 004 creates matching partial index `WHERE place_id IS NOT NULL` |

**Real gaps (confirmed):**
1. `shared/src/types.ts` — missing `LocalSite`, `GeoArea`, `UserProfile`, `UserStats`, `ThreatCheck` interfaces
2. `shared/src/validation.ts` — missing `createTrustedSiteSchema`, `zipCodeSchema`, `updateProfileSchema`, `localSiteSchema`
3. `server/src/config/env.ts` — no startup validation; missing future keys (`OPENAI_API_KEY`)
4. `server/src/routes/check.ts` — `storeCheck` parameter typed as `any`; no Redis caching; no phone stub
5. `server/src/routes/user.ts` — missing `PUT /profile` (displayName, fontSizePreference), `DELETE /account`
6. No `font_size_preference` column in users (need migration)

---

## Changes

### 1. `shared/src/types.ts` — Add missing interfaces

Append after `EmergencyAction`:

```typescript
// Local government/community sites (discovered via Places API)
export interface LocalSite {
  id: string;
  name: string;
  domain: string;
  category: string;
  description: string;
  zip_prefix: string;
  address: string | null;
  phone: string | null;
  latitude: number | null;
  longitude: number | null;
  verified: boolean;
}

// Geographic area for a 3-digit zip prefix
export interface GeoArea {
  zip_prefix: string;
  city: string | null;
  state_code: string | null;
  state_name: string | null;
  latitude: number | null;
  longitude: number | null;
}

// User profile returned from GET /api/v1/user/profile
export interface UserProfile {
  id: string;
  email: string;
  display_name: string | null;
  zip_code: string | null;
  font_size_preference: number;  // 0–4
  created_at: string;
}

// User threat check statistics
export interface UserStats {
  total: number;
  safe: number;
  caution: number;
  danger: number;
  threatsCaught: number;
}

// Single threat check history row
export interface ThreatCheck {
  id: string;
  content_type: ContentType;
  threat_level: ThreatLevel;
  summary: string;
  created_at: string;
}
```

### 2. `shared/src/validation.ts` — Add missing schemas

Append before the `export type` block:

```typescript
// ZIP code
export const zipCodeSchema = z.string()
  .regex(/^\d{5}(-\d{4})?$/, 'Please enter a valid 5-digit ZIP code');

// Trusted site creation
export const createTrustedSiteSchema = z.object({
  name: z.string().min(1, 'Site name is required').max(100),
  domain: z.string().url('Please enter a valid URL'),
  category: z.nativeEnum(TrustedSiteCategory),
  description: z.string().max(500).optional(),
});

// User profile update
export const updateProfileSchema = z.object({
  displayName: z.string().min(1).max(100).optional(),
  fontSizePreference: z.number().int().min(0).max(4).optional(),
}).refine(d => d.displayName !== undefined || d.fontSizePreference !== undefined, {
  message: 'At least one field is required',
});

// Local site response shape
export const localSiteSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  domain: z.string(),
  category: z.string(),
  description: z.string().optional(),
  zip_prefix: z.string().length(3),
  address: z.string().nullable(),
  phone: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  verified: z.boolean(),
});

// Phone number check
export const checkPhoneSchema = z.object({
  content: z.string()
    .regex(/^\+?[\d\s\-().]{7,20}$/, 'Please enter a valid phone number'),
  metadata: z.object({ source: z.string().optional() }).optional(),
});
```

Add to the export types block:
```typescript
export type CreateTrustedSiteInput = z.infer<typeof createTrustedSiteSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CheckPhoneInput = z.infer<typeof checkPhoneSchema>;
```

### 3. `server/src/config/env.ts` — Add validation and future keys

```typescript
import dotenv from 'dotenv';
import { resolve } from 'path';

dotenv.config({ path: resolve(import.meta.dirname, '../../.env') });

export const env = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL || 'postgresql://localhost:5432/seniorprotect',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  clerkSecretKey: process.env.CLERK_SECRET_KEY || '',
  clerkPublishableKey: process.env.CLERK_PUBLISHABLE_KEY || '',
  resendApiKey: process.env.RESEND_API_KEY || '',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:8081',
  googleSafeBrowsingKey: process.env.GOOGLE_SAFE_BROWSING_API_KEY || '',
  phishTankApiKey: process.env.PHISHTANK_API_KEY || '',
  currentsApiKey: process.env.CURRENTS_API_KEY || '',
  googlePlacesApiKey: process.env.GOOGLE_PLACES_API_KEY || '',
  // Voice & AI (M4+)
  openAiApiKey: process.env.OPENAI_API_KEY || '',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  // Storage (M5+)
  r2AccountId: process.env.CLOUDFLARE_R2_ACCOUNT_ID || '',
  r2AccessKeyId: process.env.CLOUDFLARE_R2_ACCESS_KEY_ID || '',
  r2SecretAccessKey: process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY || '',
  r2Bucket: process.env.CLOUDFLARE_R2_BUCKET || '',
  r2PublicUrl: process.env.CLOUDFLARE_R2_PUBLIC_URL || '',
} as const;

// Warn on missing production keys (don't throw — let specific services handle absence)
if (env.nodeEnv === 'production') {
  const required = ['DATABASE_URL', 'REDIS_URL', 'CLERK_SECRET_KEY', 'RESEND_API_KEY'];
  const missing = required.filter(k => !process.env[k]);
  if (missing.length > 0) {
    console.error(`[env] FATAL: Missing required env vars: ${missing.join(', ')}`);
    process.exit(1);
  }
  const recommended = ['GOOGLE_SAFE_BROWSING_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY'];
  const missingRec = recommended.filter(k => !process.env[k]);
  if (missingRec.length > 0) {
    console.warn(`[env] WARNING: Missing recommended env vars: ${missingRec.join(', ')}`);
  }
}
```

### 4. `server/src/routes/check.ts` — Type `storeCheck`, add phone stub

Fix `storeCheck` signature and add phone endpoint:

```typescript
import { CheckResult } from '@senior-protect/shared'; // add to imports

// Replace `result: any` with proper type:
async function storeCheck(userId: string, result: CheckResult) { ... }

// Add phone stub endpoint:
router.post('/phone', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = checkPhoneSchema.parse(req.body);
    // Phase 1: static caution result. Phase 2: Twilio Lookup.
    const result: CheckResult = {
      id: crypto.randomUUID(),
      contentType: ContentType.Phone as any,
      threatLevel: ThreatLevel.Caution,
      score: 0.4,
      confidence: 0.3,
      signals: [],
      summary: 'Phone number checking is coming soon. In the meantime, search this number at ftc.gov/phones.',
      threeQuestions: {
        whoIsThisFrom: { summary: 'Phone caller', detail: 'Unable to automatically verify phone numbers yet.', trustIndicator: ThreatLevel.Caution },
        whatDoTheyWant: { summary: 'Unknown', detail: 'We cannot determine intent from a phone number alone.', trustIndicator: ThreatLevel.Caution },
        shouldITrust: { summary: 'Verify before answering', detail: 'If you do not recognize the number, let it go to voicemail first.', trustIndicator: ThreatLevel.Caution },
      },
      checkedAt: new Date().toISOString(),
    };
    await storeCheck(req.userId!, result);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
```

Also add `checkPhoneSchema` and `ContentType` additions to the imports from shared.

### 5. Migration `007_user_preferences.sql`

```sql
-- Add user preferences: font size and future voice settings
ALTER TABLE users ADD COLUMN IF NOT EXISTS font_size_preference SMALLINT DEFAULT 2 
  CHECK (font_size_preference BETWEEN 0 AND 4);

-- future use
ALTER TABLE users ADD COLUMN IF NOT EXISTS voice_settings JSONB;
ALTER TABLE users ADD COLUMN IF NOT EXISTS push_token TEXT;
```

### 6. `server/src/routes/user.ts` — Add `PUT /profile`, `DELETE /account`

```typescript
// PUT /api/v1/user/profile
router.put('/profile', requireAuth, async (req, res, next) => {
  try {
    const input = updateProfileSchema.parse(req.body);
    const setClauses: string[] = [];
    const params: any[] = [req.userId];

    if (input.displayName !== undefined) {
      params.push(input.displayName);
      setClauses.push(`display_name = $${params.length}`);
    }
    if (input.fontSizePreference !== undefined) {
      params.push(input.fontSizePreference);
      setClauses.push(`font_size_preference = $${params.length}`);
    }

    if (setClauses.length === 0) {
      res.status(400).json({ error: 'No fields to update' });
      return;
    }

    const result = await query(
      `UPDATE users SET ${setClauses.join(', ')} WHERE id = $1
       RETURNING id, email, display_name, zip_code, font_size_preference, created_at`,
      params
    );
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/user/account
router.delete('/account', requireAuth, async (req, res, next) => {
  try {
    // Cascade deletes threat_checks, legacy data (when added) via FK
    await query('DELETE FROM users WHERE id = $1', [req.userId]);
    // Note: Clerk account deletion should be handled client-side after this returns 204
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
```

---

## Migration to Run

`server/src/db/migrations/007_user_preferences.sql` — run before tests.

---

## Test Plan

```bash
# 1. Build shared (must compile clean)
cd /Users/admin/dev2/senior-protect
npm run build:shared

# 2. Run migration
npm run db:migrate

# 3. Run all server tests
npm run test:server

# Expected: 82 pass, 0 fail
# TypeScript: 0 errors in server/, shared/
```

---

## Acceptance Criteria

- [ ] `npm run build:shared` exits 0
- [ ] `npm run test:server` reports 82 pass, 0 fail
- [ ] `LocalSite`, `GeoArea`, `UserProfile`, `UserStats`, `ThreatCheck` exported from `@senior-protect/shared`
- [ ] `createTrustedSiteSchema`, `zipCodeSchema`, `updateProfileSchema`, `checkPhoneSchema` exported from shared
- [ ] `server/src/config/env.ts` exits process in production when required keys missing
- [ ] `PUT /api/v1/user/profile` updates `display_name` and `font_size_preference`
- [ ] `DELETE /api/v1/user/account` removes user row
- [ ] `POST /api/v1/check/phone` returns caution result with helpful message
- [ ] `storeCheck` has no `any` types

---

## Commit Message

```
M0: Stabilize — add missing shared types, schemas, env validation, user endpoints

- Add LocalSite, GeoArea, UserProfile, UserStats, ThreatCheck to shared types
- Add createTrustedSiteSchema, zipCodeSchema, updateProfileSchema, checkPhoneSchema
- Add production env validation with graceful warnings
- Add future API keys (OpenAI, Anthropic, R2) to env config
- Fix storeCheck any typing in check.ts
- Add POST /check/phone stub (caution with ftc.gov guidance)
- Add PUT /user/profile (displayName, fontSizePreference)
- Add DELETE /user/account
- Add migration 007: font_size_preference, voice_settings, push_token columns
```
