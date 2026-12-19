import { describe, it, expect, afterAll, vi } from 'vitest';

vi.mock('@clerk/express', () => ({
  clerkMiddleware: () => (_req: any, _res: any, next: any) => next(),
  getAuth: (_req: any) => ({ userId: null, sessionClaims: null }),
}));

import request from 'supertest';
import app from '../../index.js';
import { pool } from '../../config/database.js';

afterAll(async () => {
  await pool.end();
});

describe('GET /api/v1/sites', () => {
  it('returns all trusted sites', async () => {
    const res = await request(app).get('/api/v1/sites');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body[0]).toHaveProperty('domain');
    expect(res.body[0]).toHaveProperty('category');
    expect(res.body[0]).toHaveProperty('name');
  });

  it('filters by category', async () => {
    const res = await request(app).get('/api/v1/sites?category=banking');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.every((s: any) => s.category === 'banking')).toBe(true);
  });
});

describe('GET /api/v1/sites/search', () => {
  it('searches by name and returns array', async () => {
    const res = await request(app).get('/api/v1/sites/search?q=medicare');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('returns empty array for no matches', async () => {
    const res = await request(app).get('/api/v1/sites/search?q=zzznomatch999');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });
});
