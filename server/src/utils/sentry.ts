/**
 * Sentry error monitoring — server-side.
 * Gracefully no-ops if SENTRY_DSN is not set.
 *
 * Must be initialized before all other imports in index.ts.
 */
import * as Sentry from '@sentry/node';
import { env } from '../config/env.js';

export function initSentry(): void {
  if (!env.sentryDsn) {
    console.log('[sentry] SENTRY_DSN not set — monitoring disabled');
    return;
  }

  Sentry.init({
    dsn: env.sentryDsn,
    environment: env.nodeEnv,
    // Capture 100% of transactions in development, 10% in production
    tracesSampleRate: env.nodeEnv === 'production' ? 0.1 : 1.0,
    // Capture 20% of user sessions
    profilesSampleRate: 0.2,
    integrations: [
      Sentry.httpIntegration(),
    ],
    beforeSend(event) {
      // Strip PII from breadcrumbs (Sentry v10: breadcrumbs is Breadcrumb[])
      if (Array.isArray(event.breadcrumbs)) {
        event.breadcrumbs = (event.breadcrumbs as Sentry.Breadcrumb[]).map((b) => ({ ...b, data: undefined }));
      }
      return event;
    },
  });

  console.log(`[sentry] Initialized (env: ${env.nodeEnv})`);
}

export function captureException(err: unknown, context?: Record<string, unknown>): void {
  if (!env.sentryDsn) return;
  Sentry.withScope((scope) => {
    if (context) scope.setExtras(context);
    Sentry.captureException(err);
  });
}

export function captureMessage(msg: string, level: Sentry.SeverityLevel = 'info'): void {
  if (!env.sentryDsn) return;
  Sentry.captureMessage(msg, level);
}

/** Flush pending events — call before process exit */
export async function flushSentry(): Promise<void> {
  if (!env.sentryDsn) return;
  await Sentry.flush(2000);
}
