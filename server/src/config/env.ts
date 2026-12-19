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
  // Subscriptions (Milestone 3+)
  revenuecatWebhookSecret: process.env.REVENUECAT_WEBHOOK_SECRET || '',
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  // Voice & AI (Milestone 4+)
  openAiApiKey: process.env.OPENAI_API_KEY || '',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  // Audio storage — Cloudflare R2 (Milestone 5+)
  r2AccountId: process.env.CLOUDFLARE_R2_ACCOUNT_ID || '',
  r2AccessKeyId: process.env.CLOUDFLARE_R2_ACCESS_KEY_ID || '',
  r2SecretAccessKey: process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY || '',
  r2Bucket: process.env.CLOUDFLARE_R2_BUCKET || '',
  r2PublicUrl: process.env.CLOUDFLARE_R2_PUBLIC_URL || '',
  // SMS notifications via Twilio
  twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || '',
  twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || '',
  twilioFromNumber: process.env.TWILIO_FROM_NUMBER || '',
  // Error monitoring
  sentryDsn: process.env.SENTRY_DSN || '',
} as const;

// Production guard: exit if required keys are missing
if (env.nodeEnv === 'production') {
  const required: (keyof typeof env)[] = [
    'databaseUrl', 'redisUrl', 'clerkSecretKey', 'resendApiKey',
  ];
  const missing = required.filter((k) => !env[k]);
  if (missing.length > 0) {
    console.error(`[env] FATAL: Missing required environment variables: ${missing.join(', ')}`);
    process.exit(1);
  }

  // Warn about recommended keys (services degrade gracefully without them)
  const recommended: (keyof typeof env)[] = [
    'googleSafeBrowsingKey', 'currentsApiKey', 'openAiApiKey', 'anthropicApiKey',
  ];
  const missingRec = recommended.filter((k) => !env[k]);
  if (missingRec.length > 0) {
    console.warn(`[env] WARNING: Missing recommended vars (features may be limited): ${missingRec.join(', ')}`);
  }
}
