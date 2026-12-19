import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

const TEST_USER_ID = vi.hoisted(() => 'user_test_integration_002');
const TEST_USER_EMAIL = vi.hoisted(() => 'test-user@seniorprotect.test');
const TEST_USER_NAME = vi.hoisted(() => 'Dorothy Test');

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
  await pool.query('DELETE FROM threat_checks WHERE user_id = $1', [TEST_USER_ID]);
  await pool.query('DELETE FROM users WHERE id = $1', [TEST_USER_ID]);
  await pool.end();
});

describe('GET /api/v1/user/profile', () => {
  it('returns user profile with required fields', async () => {
    const res = await request(app).get('/api/v1/user/profile');

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('id');
    expect(res.body).toHaveProperty('email');
    expect(res.body).toHaveProperty('font_size_preference');
    expect(typeof res.body.font_size_preference).toBe('number');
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

  it('rejects font size out of range with 400', async () => {
    const res = await request(app)
      .put('/api/v1/user/profile')
      .send({ fontSizePreference: 99 });
    expect(res.status).toBe(400);
  });

  it('rejects request with no fields with 400', async () => {
    const res = await request(app).put('/api/v1/user/profile').send({});
    expect(res.status).toBe(400);
  });
});

describe('GET /api/v1/user/statistics', () => {
  it('returns aggregated counts with all fields', async () => {
    const res = await request(app).get('/api/v1/user/statistics');

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('total');
    expect(res.body).toHaveProperty('safe');
    expect(res.body).toHaveProperty('caution');
    expect(res.body).toHaveProperty('danger');
    expect(res.body).toHaveProperty('threatsCaught');
    expect(typeof res.body.total).toBe('number');
  });
});

describe('GET /api/v1/user/checks', () => {
  it('returns recent checks array', async () => {
    const res = await request(app).get('/api/v1/user/checks');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('respects limit param', async () => {
    const res = await request(app).get('/api/v1/user/checks?limit=2');

    expect(res.status).toBe(200);
    expect(res.body.length).toBeLessThanOrEqual(2);
  });
});

describe('PUT /api/v1/user/zip', () => {
  it('accepts valid 5-digit zip', async () => {
    const res = await request(app).put('/api/v1/user/zip').send({ zipCode: '02101' });

    expect(res.status).toBe(200);
    expect(res.body.zipCode).toBe('02101');
  });

  it('rejects alphabetical zip with 400', async () => {
    const res = await request(app).put('/api/v1/user/zip').send({ zipCode: 'ABCDE' });
    expect(res.status).toBe(400);
  });

  it('rejects missing zip with 400', async () => {
    const res = await request(app).put('/api/v1/user/zip').send({});
    expect(res.status).toBe(400);
  });
});
