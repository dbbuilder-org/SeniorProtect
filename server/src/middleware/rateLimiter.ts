import rateLimit from 'express-rate-limit';
import { Request } from 'express';

// Applied only to /api/v1/check/* routes — enforces product promise of 100 checks/hour per user
export const checkRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 100,                  // 100 checks per hour per authenticated user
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
