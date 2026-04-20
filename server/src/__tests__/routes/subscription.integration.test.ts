import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

const TEST_USER_ID = vi.hoisted(() => 'user_test_sub_001');
const TEST_USER_EMAIL = vi.hoisted(() => 'test-sub@seniorprotect.test');
const TEST_USER_NAME = vi.hoisted(() => 'Dorothy Sub');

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
    `INSERT INTO users (id, email, display_name) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING`,
    [TEST_USER_ID, TEST_USER_EMAIL, TEST_USER_NAME]
  );
});

afterAll(async () => {
  await pool.query('DELETE FROM gift_codes WHERE purchased_by_email = $1', ['test-gift@example.com']);
  await pool.query('DELETE FROM users WHERE id = $1', [TEST_USER_ID]);
  await pool.end();
});

describe('GET /api/v1/subscription/status', () => {
  it('returns free status for new user', async () => {
    const res = await request(app).get('/api/v1/subscription/status');

    expect(res.status).toBe(200);
    expect(res.body.tier).toBe('free');
    expect(res.body.isPremium).toBe(false);
    expect(res.body.expiresAt).toBeNull();
  });
});

describe('POST /api/v1/subscription/gift/redeem', () => {
  it('rejects non-existent gift code with 400', async () => {
    const res = await request(app)
      .post('/api/v1/subscription/gift/redeem')
      .send({ code: 'FAKE-CODE-THAT-DOES-NOT-EXIST' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('RedemptionFailed');
  });

  it('rejects empty code with 400', async () => {
    const res = await request(app)
      .post('/api/v1/subscription/gift/redeem')
      .send({ code: '' });

    expect(res.status).toBe(400);
  });

  it('accepts a valid gift code and upgrades user', async () => {
    // Manually insert a gift code for testing
    const code = 'TEST-GIFT-CODE-1';
    await pool.query(
      `INSERT INTO gift_codes (code, duration_months, purchased_by_email)
       VALUES ($1, 1, 'test-gift@example.com')
       ON CONFLICT (code) DO NOTHING`,
      [code]
    );

    const res = await request(app)
      .post('/api/v1/subscription/gift/redeem')
      .send({ code });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.expiresAt).toBeTruthy();

    // Status should now be premium
    const statusRes = await request(app).get('/api/v1/subscription/status');
    expect(statusRes.body.isPremium).toBe(true);
    expect(statusRes.body.tier).toBe('premium');
  });

  it('rejects already-redeemed code with 400', async () => {
    const res = await request(app)
      .post('/api/v1/subscription/gift/redeem')
      .send({ code: 'TEST-GIFT-CODE-1' });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('already been redeemed');
  });
});

describe('POST /api/v1/subscription/restore', () => {
  it('returns current subscription status', async () => {
    const res = await request(app).post('/api/v1/subscription/restore').send({});

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('tier');
    expect(res.body).toHaveProperty('isPremium');
  });
});
