/**
 * AI enrichment integration tests.
 *
 * These tests exercise the profile routes without actually calling the Anthropic API:
 * - GET /api/v1/legacy/profile returns the current (possibly null) profile
 * - POST /api/v1/legacy/profile/generate returns 422 when insufficient data
 *
 * Full AI synthesis (with live API calls) is validated manually after seeding
 * enough test responses.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

const TEST_USER_ID = vi.hoisted(() => 'user_test_ai_001');
const TEST_USER_EMAIL = vi.hoisted(() => 'test-ai@seniorprotect.test');
const TEST_USER_NAME = vi.hoisted(() => 'Agnes AI');

vi.mock('@clerk/express', () => ({
  clerkMiddleware: () => (_req: any, _res: any, next: any) => next(),
  getAuth: (_req: any) => ({
    userId: TEST_USER_ID,
    sessionClaims: { email: TEST_USER_EMAIL, name: TEST_USER_NAME },
  }),
}));

import request from 'supertest';
import app from '../../index.js';
import { pool } from '../../config/database.js';

beforeAll(async () => {
  await pool.query(
    `INSERT INTO users (id, email, display_name, subscription_tier)
     VALUES ($1, $2, $3, 'premium')
     ON CONFLICT (id) DO UPDATE SET subscription_tier = 'premium'`,
    [TEST_USER_ID, TEST_USER_EMAIL, TEST_USER_NAME]
  );
});

afterAll(async () => {
  await pool.query('DELETE FROM legacy_responses WHERE user_id = $1', [TEST_USER_ID]);
  await pool.query('DELETE FROM legacy_sessions WHERE user_id = $1', [TEST_USER_ID]);
  await pool.query('DELETE FROM users WHERE id = $1', [TEST_USER_ID]);
  await pool.end();
});

describe('GET /api/v1/legacy/profile', () => {
  it('returns null profile and 0 responses for new user', async () => {
    const res = await request(app).get('/api/v1/legacy/profile');
    expect(res.status).toBe(200);
    expect(res.body.profile).toBeNull();
    expect(res.body.responsesWithText).toBe(0);
    expect(res.body).toHaveProperty('profileGeneratedAt');
  });
});

describe('POST /api/v1/legacy/profile/generate', () => {
  it('returns 422 when user has fewer than 5 substantive responses', async () => {
    // Create session
    await request(app).get('/api/v1/legacy/session');

    const res = await request(app)
      .post('/api/v1/legacy/profile/generate')
      .send({});

    expect(res.status).toBe(422);
    expect(res.body.error).toBe('InsufficientData');
    expect(res.body).toHaveProperty('responsesWithText');
  });

  it('returns 422 when responses are too short (< 30 chars)', async () => {
    // Save some very short responses
    for (let i = 1; i <= 5; i++) {
      await request(app)
        .post('/api/v1/legacy/responses')
        .send({ questionId: i, responseText: 'Short.' });
    }

    const res = await request(app)
      .post('/api/v1/legacy/profile/generate')
      .send({});

    // Short responses don't count toward the 5-response threshold
    expect(res.status).toBe(422);
  });
});

describe('GET /api/v1/legacy/profile after substantive responses', () => {
  it('returns correct responsesWithText count after saving longer responses', async () => {
    // Save 3 substantive (>= 30 chars) responses
    const substantiveText =
      'I grew up in a small town in Ohio where everyone knew everyone and we spent summers swimming in the creek.';

    for (let i = 2; i <= 4; i++) {
      await request(app)
        .post('/api/v1/legacy/responses')
        .send({ questionId: i, responseText: substantiveText });
    }

    const res = await request(app).get('/api/v1/legacy/profile');
    expect(res.status).toBe(200);
    // At least 3 substantive public responses now
    expect(res.body.responsesWithText).toBeGreaterThanOrEqual(3);
  });
});
