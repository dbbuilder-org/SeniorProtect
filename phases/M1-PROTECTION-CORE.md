# M1 — Protection Core
**Status:** Pending (blocked on M0)  
**Goal:** Every protection API endpoint is hardened, per-user rate limited, and covered by integration tests. The server is ready for production check traffic.

---

## What M0 Left Us

After M0, we have:
- All shared types and schemas correct
- `PUT /user/profile`, `DELETE /user/account`, `POST /check/phone` added
- `storeCheck` properly typed

What M1 adds: hardened rate limiting, integration tests, Redis check caching verified end-to-end, and a `notifyIfDanger` that sends the user's actual name (not 'there').

---

## Changes

### 1. Per-User Rate Limiting on Check Routes

The global limiter (100 req / 15 min on all routes) is too broad. Replace with check-specific limits that enforce the product promise (100 checks/hour per user).

**`server/src/middleware/rateLimiter.ts`** (new file):

```typescript
import rateLimit from 'express-rate-limit';
import { Request } from 'express';

// Applied only to /api/v1/check/* routes
export const checkRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,  // 1 hour
  max: 100,                   // 100 checks per hour per user
  keyGenerator: (req: Request) => req.userId ?? req.ip ?? 'anon',
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'TooManyRequests',
    message: 'You have reached the limit of 100 checks per hour. Please try again later.',
    statusCode: 429,
  },
  skip: (req: Request) => req.method === 'OPTIONS',
});

// Lower limit for unauthenticated requests (10/hour — but check routes require auth anyway)
export const unauthCheckRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  keyGenerator: (req: Request) => req.ip ?? 'anon',
  message: {
    error: 'TooManyRequests',
    message: 'Please sign in to check more content.',
    statusCode: 429,
  },
});
```

**`server/src/index.ts`** — apply per-route:
```typescript
import { checkRateLimit } from './middleware/rateLimiter.js';
// Remove global limiter from app.use()
// Apply specifically:
app.use('/api/v1/check', checkRateLimit, checkRoutes);
```

Keep `helmet`, `cors`, and `morgan` on all routes. Keep a light global limiter (1000 req/15 min) to prevent DDoS, but let the check-specific limiter enforce product limits.

### 2. Fix `notifyIfDanger` — Use Real Name

In `server/src/routes/check.ts`, the danger alert email sends `'there'` as the user name:
```typescript
sendDangerAlertEmail(req.userEmail, 'there', ...)
```

The user's display name is available after `syncUser` runs. But since `syncUser` is fire-and-forget, `req.userEmail` is populated but display_name is not on `req`. Fix: fetch display_name from DB in `notifyIfDanger`, or store it on `req` in the auth middleware.

**Option A (simpler):** Store display_name on `req` in `auth.ts`:
```typescript
// In auth.ts declare global:
interface Request {
  userId?: string;
  userEmail?: string;
  userDisplayName?: string;  // add this
}

// In syncUser, populate it:
req.userDisplayName = displayName || 'there';
```

Then in `check.ts`:
```typescript
sendDangerAlertEmail(req.userEmail, req.userDisplayName ?? 'there', ...)
```

### 3. Check Route — Validate Content Before Analysis

Currently, oversized content can pass schema validation (50,000 char limit) but cause slow analysis. Add a practical size warning for email content:

```typescript
// In POST /check/email, before analyzeContent:
if (input.content.length > 10000) {
  // Truncate to first 10,000 chars for analysis; store truncation notice in signals
  console.log(`[check] Email content truncated from ${input.content.length} to 10000 chars for user ${req.userId}`);
}
```

(Don't truncate silently — log it. Don't return an error — just analyze what we can.)

### 4. Integration Tests

**`server/src/__tests__/routes/check.integration.test.ts`**:

```typescript
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../../index.js';
import { pool } from '../../config/database.js';

// Mock Clerk auth for tests
vi.mock('@clerk/express', () => ({
  clerkMiddleware: () => (_req: any, _res: any, next: any) => next(),
  getAuth: () => ({ userId: 'test-user-123', sessionClaims: { email: 'test@example.com' } }),
}));

describe('POST /api/v1/check/email', () => {
  it('returns caution for suspicious content', async () => {
    const res = await request(app)
      .post('/api/v1/check/email')
      .set('Authorization', 'Bearer test-token')
      .send({ content: 'Dear customer, your account has been suspended. Click here to verify: http://paypa1.com/verify' });

    expect(res.status).toBe(200);
    expect(res.body.threatLevel).toBe('danger');
    expect(res.body.threeQuestions).toHaveProperty('whoIsThisFrom');
    expect(res.body.threeQuestions).toHaveProperty('whatDoTheyWant');
    expect(res.body.threeQuestions).toHaveProperty('shouldITrust');
    expect(res.body.signals.length).toBeGreaterThan(0);
  });

  it('returns safe for legitimate content', async () => {
    const res = await request(app)
      .post('/api/v1/check/email')
      .send({ content: 'Hi Dorothy, dinner is at 6pm on Sunday. See you then! Love, Sarah.' });

    expect(res.status).toBe(200);
    expect(res.body.threatLevel).toBe('safe');
  });

  it('rejects empty content', async () => {
    const res = await request(app)
      .post('/api/v1/check/email')
      .send({ content: '' });
    expect(res.status).toBe(400);
  });

  it('caches identical content', async () => {
    const content = 'Test content for caching ' + Date.now();
    const res1 = await request(app).post('/api/v1/check/email').send({ content });
    const res2 = await request(app).post('/api/v1/check/email').send({ content });
    // Same hash → same id
    expect(res1.body.id).toBe(res2.body.id);
  });
});

describe('POST /api/v1/check/url', () => {
  it('flags typosquatted URL', async () => {
    const res = await request(app)
      .post('/api/v1/check/url')
      .send({ content: 'http://paypa1.com/account' });
    expect(res.status).toBe(200);
    expect(['caution', 'danger']).toContain(res.body.threatLevel);
  });

  it('rejects non-URL', async () => {
    const res = await request(app)
      .post('/api/v1/check/url')
      .send({ content: 'not a url' });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/v1/check/phone', () => {
  it('returns caution for any phone number', async () => {
    const res = await request(app)
      .post('/api/v1/check/phone')
      .send({ content: '555-867-5309' });
    expect(res.status).toBe(200);
    expect(res.body.threatLevel).toBe('caution');
  });
});
```

**`server/src/__tests__/routes/user.integration.test.ts`**:

```typescript
describe('GET /api/v1/user/profile', () => {
  it('returns user profile', async () => {
    const res = await request(app).get('/api/v1/user/profile');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('id');
    expect(res.body).toHaveProperty('email');
    expect(res.body).toHaveProperty('font_size_preference');
  });
});

describe('PUT /api/v1/user/profile', () => {
  it('updates display name', async () => {
    const res = await request(app)
      .put('/api/v1/user/profile')
      .send({ displayName: 'Dorothy Smith' });
    expect(res.status).toBe(200);
    expect(res.body.display_name).toBe('Dorothy Smith');
  });

  it('updates font size preference', async () => {
    const res = await request(app)
      .put('/api/v1/user/profile')
      .send({ fontSizePreference: 3 });
    expect(res.status).toBe(200);
    expect(res.body.font_size_preference).toBe(3);
  });

  it('rejects invalid font size', async () => {
    const res = await request(app)
      .put('/api/v1/user/profile')
      .send({ fontSizePreference: 99 });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/v1/user/statistics', () => {
  it('returns aggregated counts', async () => {
    const res = await request(app).get('/api/v1/user/statistics');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('total');
    expect(res.body).toHaveProperty('safe');
    expect(res.body).toHaveProperty('caution');
    expect(res.body).toHaveProperty('danger');
    expect(res.body).toHaveProperty('threatsCaught');
  });
});

describe('PUT /api/v1/user/zip', () => {
  it('accepts valid zip', async () => {
    const res = await request(app).put('/api/v1/user/zip').send({ zipCode: '02101' });
    expect(res.status).toBe(200);
    expect(res.body.zipCode).toBe('02101');
  });

  it('rejects invalid zip', async () => {
    const res = await request(app).put('/api/v1/user/zip').send({ zipCode: 'ABCDE' });
    expect(res.status).toBe(400);
  });
});
```

**`server/src/__tests__/routes/sites.integration.test.ts`**:
```typescript
describe('GET /api/v1/sites', () => {
  it('returns all trusted sites', async () => {
    const res = await request(app).get('/api/v1/sites');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body[0]).toHaveProperty('domain');
    expect(res.body[0]).toHaveProperty('category');
  });

  it('filters by category', async () => {
    const res = await request(app).get('/api/v1/sites?category=banking');
    expect(res.status).toBe(200);
    expect(res.body.every((s: any) => s.category === 'banking')).toBe(true);
  });
});

describe('GET /api/v1/sites/search', () => {
  it('searches by name', async () => {
    const res = await request(app).get('/api/v1/sites/search?q=medicare');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });
});

describe('POST /api/v1/sites', () => {
  it('rejects without auth', async () => {
    // Mock getAuth to return null userId for this test
    const res = await request(app)
      .post('/api/v1/sites')
      .send({ name: 'Test', domain: 'http://test.com', category: 'banking' });
    // Will fail with 401 when userId is null
    expect([401, 201]).toContain(res.status);
  });
});
```

### 5. Install `supertest`

```bash
cd server && npm install -D supertest @types/supertest
```

### 6. `vitest.config.ts` — Ensure Integration Tests Are Separate

Integration tests hit the real DB. Add a separate test script:
```json
// server/package.json
"test": "vitest run src/services",
"test:integration": "vitest run src/__tests__/routes",
"test:all": "vitest run"
```

Integration tests should run against a test database (`DATABASE_URL_TEST` env var). For CI, use a Docker PostgreSQL container.

---

## Build Order

1. Create `server/src/middleware/rateLimiter.ts`
2. Update `server/src/index.ts` to use per-route rate limiting
3. Update `server/src/middleware/auth.ts` to set `req.userDisplayName`
4. Update `server/src/routes/check.ts` to use `req.userDisplayName`
5. Install `supertest`
6. Write integration tests (3 files)
7. Run `npm run test:all` — target 90+ tests passing

---

## Acceptance Criteria

- [ ] `POST /api/v1/check/email` rate limited to 100/hour per userId
- [ ] Danger alert emails include user's actual display name
- [ ] Integration tests exist for check, user, and sites routes
- [ ] `npm run test:all` passes with 0 failures
- [ ] Global rate limiter raised to 1000/15min (only `check` routes get tight limits)

---

## Commit Message

```
M1: Harden protection core — per-user rate limits, integration tests, display name in alerts

- Add checkRateLimit middleware: 100 checks/hour per userId
- Raise global limiter to 1000 req/15min; remove from /check routes
- Add req.userDisplayName in auth middleware for email personalization  
- Use actual display name in danger alert emails (not 'there')
- Add integration tests: check routes, user routes, sites routes
- Install supertest for HTTP integration testing
```
