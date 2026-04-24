// Sentry must be initialized before any other imports
import { initSentry } from './utils/sentry.js';
initSentry();

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { clerkMiddleware } from '@clerk/express';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { env } from './config/env.js';
import { initRedis, cache } from './config/redis.js';
import { pool } from './config/database.js';
import { errorHandler } from './middleware/errorHandler.js';
import { checkRateLimit } from './middleware/rateLimiter.js';
import sitesRoutes from './routes/sites.js';
import checkRoutes from './routes/check.js';
import userRoutes from './routes/user.js';
import alertsRoutes from './routes/alerts.js';
import subscriptionRoutes from './routes/subscription.js';
import legacyRoutes from './routes/legacy.js';
import voiceRoutes from './routes/voice.js';
import publicShareRoutes from './routes/publicShare.js';
import { startResourcePolling } from './jobs/resourcePolling.js';
import { startDailyReminderJob } from './jobs/dailyReminder.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const app = express();

// Static audio files (generated question TTS + on-demand TTS cache)
app.use('/audio', express.static(join(__dirname, '..', '..', 'audio'), {
  maxAge: '7d',
  immutable: true,
}));

// Public story share pages — no auth, no rate limit, no CSP interference
app.use('/share', publicShareRoutes);

// Security & parsing
app.use(helmet());
app.use(cors({ origin: env.corsOrigin, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));

// Clerk auth middleware (populates auth state on all requests)
app.use(clerkMiddleware());

// Global rate limiter (DDoS protection) — broad limit, check routes have their own tighter limit
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'TooManyRequests', message: 'Please try again later.', statusCode: 429 },
});
app.use(globalLimiter);

// Health check — probes each service dependency
app.get('/health', async (_req, res) => {
  const services: Record<string, 'ok' | 'degraded' | 'error'> = {
    database: 'error',
    redis: 'degraded', // degraded = in-memory fallback, not a hard failure
    openai: env.openAiApiKey ? 'ok' : 'degraded',
    anthropic: env.anthropicApiKey ? 'ok' : 'degraded',
  };

  // Probe DB
  try {
    await pool.query('SELECT 1');
    services.database = 'ok';
  } catch {
    services.database = 'error';
  }

  // Probe Redis (set/get a health key)
  try {
    await cache.set('health:ping', '1', 5);
    const val = await cache.get('health:ping');
    services.redis = val === '1' ? 'ok' : 'degraded';
  } catch {
    services.redis = 'degraded';
  }

  const hasError = Object.values(services).includes('error');
  const status = hasError ? 'degraded' : 'ok';

  res.status(hasError ? 503 : 200).json({
    status,
    version: '2.1.0',
    timestamp: new Date().toISOString(),
    services,
  });
});

// Routes
app.use('/api/v1/sites', sitesRoutes);
app.use('/api/v1/check', checkRateLimit, checkRoutes);
app.use('/api/v1/user', userRoutes);
app.use('/api/v1/alerts', alertsRoutes);
app.use('/api/v1/subscription', subscriptionRoutes);
app.use('/api/v1/legacy', legacyRoutes);
app.use('/api/v1/voice', voiceRoutes);

// Error handler
app.use(errorHandler);

export async function start() {
  await initRedis();
  startResourcePolling();
  startDailyReminderJob();
  app.listen(env.port, () => {
    console.log(`SeniorProtect server running on port ${env.port} (${env.nodeEnv})`);
  });
}

// Only bind the port when running as the entry point (not when imported by tests)
if (!process.env.VITEST) {
  start().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

export default app;
