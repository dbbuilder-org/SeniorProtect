import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

// vi.hoisted runs before all imports — these values are safe to use in vi.mock factories
const TEST_USER_ID = vi.hoisted(() => 'user_test_integration_001');
const TEST_USER_EMAIL = vi.hoisted(() => 'test@seniorprotect.test');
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

describe('POST /api/v1/check/email', () => {
  it('flags suspicious phishing email as danger or caution', async () => {
    const res = await request(app)
      .post('/api/v1/check/email')
      .send({
        content:
          'Dear customer, your account has been suspended. Click here to verify immediately: http://paypa1.com/verify',
      });

    expect(res.status).toBe(200);
    expect(['caution', 'danger']).toContain(res.body.threatLevel);
    expect(res.body.threeQuestions).toHaveProperty('whoIsThisFrom');
    expect(res.body.threeQuestions).toHaveProperty('whatDoTheyWant');
    expect(res.body.threeQuestions).toHaveProperty('shouldITrust');
    expect(res.body.signals.length).toBeGreaterThan(0);
    expect(res.body.checkedAt).toBeTruthy();
  });

  it('returns safe for benign content', async () => {
    const res = await request(app)
      .post('/api/v1/check/email')
      .send({ content: 'Hi Dorothy, dinner is at 6pm Sunday. See you then! Love, Sarah.' });

    expect(res.status).toBe(200);
    expect(res.body.threatLevel).toBe('safe');
  });

  it('rejects empty content with 400', async () => {
    const res = await request(app).post('/api/v1/check/email').send({ content: '' });
    expect(res.status).toBe(400);
  });

  it('caches identical content — same id on second call', async () => {
    const content = 'Test content for caching ' + Date.now();
    const res1 = await request(app).post('/api/v1/check/email').send({ content });
    const res2 = await request(app).post('/api/v1/check/email').send({ content });
    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    expect(res1.body.id).toBe(res2.body.id);
  });
});

describe('POST /api/v1/check/text', () => {
  it('flags text scam as caution or danger', async () => {
    const res = await request(app)
      .post('/api/v1/check/text')
      .send({ content: 'URGENT: You have won $1000 gift card! Click http://bit.ly/w1nner-prize to claim your prize now before it expires. Act immediately!' });

    expect(res.status).toBe(200);
    expect(['caution', 'danger']).toContain(res.body.threatLevel);
  });

  it('rejects oversized content with 400', async () => {
    const res = await request(app)
      .post('/api/v1/check/text')
      .send({ content: 'a'.repeat(5001) });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/v1/check/url', () => {
  it('flags typosquatted domain as caution or danger', async () => {
    const res = await request(app)
      .post('/api/v1/check/url')
      .send({ content: 'http://paypa1.com/account' });

    expect(res.status).toBe(200);
    expect(['caution', 'danger']).toContain(res.body.threatLevel);
  });

  it('rejects non-URL with 400', async () => {
    const res = await request(app)
      .post('/api/v1/check/url')
      .send({ content: 'not a url' });
    expect(res.status).toBe(400);
  });

  it('returns a result for a well-known safe URL', async () => {
    const res = await request(app)
      .post('/api/v1/check/url')
      .send({ content: 'https://www.medicare.gov/' });

    expect(res.status).toBe(200);
    expect(res.body.threatLevel).toBe('safe');
  });
});

describe('POST /api/v1/check/phone', () => {
  it('returns caution for any phone number (stub)', async () => {
    const res = await request(app)
      .post('/api/v1/check/phone')
      .send({ content: '555-867-5309' });

    expect(res.status).toBe(200);
    expect(res.body.threatLevel).toBe('caution');
    expect(res.body.summary).toContain('ftc.gov');
  });

  it('rejects malformed phone number with 400', async () => {
    const res = await request(app)
      .post('/api/v1/check/phone')
      .send({ content: 'not-a-phone' });
    expect(res.status).toBe(400);
  });
});
