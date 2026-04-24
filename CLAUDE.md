# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Senior Protection App ("SeniorProtect") — a mobile-first app protecting seniors (65+) from online scams, phishing, and fraud. The app is built and deployed; spec documents (`01-` prefixed `.md` files at root) provide product context.

## Monorepo Structure

npm workspaces: `shared/` · `server/` · `app/`

```
senior-protect/
├── shared/        # @senior-protect/shared — Zod schemas, TypeScript types, constants
├── server/        # Express API (TypeScript, ES modules)
└── app/           # Expo SDK 54 + expo-router mobile app
```

## Commands

**From root:**
```bash
npm run dev:server              # Server in watch mode (tsx)
npm run dev:app                 # Expo dev server
npm run build:shared            # Compile shared types (run before server build)
npm run build:server            # Compile server to dist/
npm run test:server             # Vitest unit tests (82 tests)
npm run db:migrate              # Run all pending SQL migrations
npm run db:seed                 # Seed DB with test data
npm run legacy:seed-questions   # Seed 100 legacy questions into DB
npm run legacy:generate-audio   # Generate TTS MP3s (requires OPENAI_API_KEY)
npx vitest run server/src/__tests__/routes/  # Integration tests (50 tests)
```

**Server only (`cd server`):**
```bash
npm run dev                 # tsx watch src/index.ts
npm run test                # Vitest
npm run test -- --reporter=verbose  # Verbose test output
npx vitest run src/services/analysis/__tests__/patternMatcher.test.ts  # Single test file
```

**App only (`cd app`):**
```bash
npm start                   # Expo dev server
npm run ios                 # iOS simulator
npm run android             # Android simulator
```

## Server Architecture

**Entry:** `server/src/index.ts` — middleware stack: Helmet → CORS → Morgan → Clerk auth → rate limiting → routes

**Routes** (`server/src/routes/`):
- `check.ts` — `POST /api/v1/check/{email|text|url}` — runs content through analysis engine, stores result in `threat_checks`, sends Resend email on `danger`
- `sites.ts` — trusted sites CRUD + `GET /local?zip=` for geo-based local resources
- `user.ts` — profile, zip code, stats
- `alerts.ts` — threat alert history
- `legacy.ts` — Legacy CRUD: session, questions, responses, share tokens + public `GET /shared/:token`
- `voice.ts` — `POST /api/v1/voice/transcribe` (multer multipart → Whisper STT)

**Analysis Engine** (`server/src/services/analysis/`):
- `engine.ts` — orchestrates parallel analysis
- `patternMatcher.ts`, `urlAnalyzer.ts`, `scoringAlgorithm.ts` — core detection; all have unit tests
- `safeBrowsing.ts`, `phishTank.ts` — external API integrations
- `threeQuestions.ts` — generates "Who is this from / What do they want / Should I trust?" response

**Auth middleware** (`server/src/middleware/auth.ts`):
- `requireAuth` extracts Clerk userId from JWT, syncs new users to local DB on first request, sends welcome email, populates `req.userId` / `req.userEmail`

**Legacy services** (`server/src/services/legacy/`):
- `questionService.ts` — `getNextQuestion` (respects `servedAfterCount` gate), `getOrCreateSession`, `seedLegacyQuestions`
- `responseService.ts` — save (upsert), update, list responses
- `shareTokenService.ts` — create/list/delete tokens, `resolveShareToken` (public)

**Voice** (`server/scripts/generateQuestionAudio.ts`):
- Run `npm run legacy:generate-audio` with `OPENAI_API_KEY` set to generate MP3s for all 100 questions
- Output: `server/audio/questions/q{id}.mp3` (gitignored)
- Served at `GET /audio/questions/q{id}.mp3` via Express static middleware
- App plays via `expo-av`; `VoicePlayer` component at `app/components/voice/VoicePlayer.tsx`
- `VoiceRecorder` records m4a, POSTs to `/api/v1/voice/transcribe`, appends Whisper transcript to text input

**Background jobs** (`server/src/jobs/`):
- `resourcePolling.ts` — cron at 3 AM daily; calls `localResourceAgent` (Google Places) for user zip prefixes that haven't been refreshed in 90 days

**DB** (`server/src/db/`):
- `pool.ts` — `pg` Pool (max 20 connections)
- `migrations/` — four SQL files applied in order by `migrate.ts`
- `seed.ts` — test data

## App Architecture

**Entry:** `app/app/_layout.tsx` — providers: `ClerkProvider → SafeAreaProvider → AuthProvider → TextSizeProvider`

**Screens** (`app/app/`):
- `(auth)/` — login, register (two-step: create → email verification)
- `(tabs)/` — index (dashboard), alerts, sites, check-email, check-text, check-results, settings
- `emergency.tsx` — standalone emergency help

**Contexts** (`app/contexts/`):
- `AuthContext.tsx` — wraps Clerk; wires `getToken` into the API client; exposes `{ user, isLoading, isAuthenticated, logout }`
- `TextSizeContext.tsx` — font size preference for accessibility

**API client** (`app/lib/api.ts`) — `ApiClient` class with injectable `tokenGetter`; base URL from `EXPO_PUBLIC_API_URL`

**UI components** (`app/components/ui/`) — custom library; no third-party component frameworks. All components must meet senior accessibility standards: 18pt+ text, 60px+ touch targets, 7:1 contrast ratio.

## Shared Workspace

`shared/src/types.ts` — canonical enums (`ThreatLevel`: safe/caution/danger; `ContentType`; `TrustedSiteCategory`) and interfaces (`CheckResult`, `ThreatSignal`, `ThreeQuestions`, `TrustedSite`)

`shared/src/validation.ts` — Zod schemas for all API request/response shapes; import from `@senior-protect/shared`

After editing `shared/`, run `npm run build:shared` before starting the server.

## Database

**Local dev:** OrbStack Docker container `seniorprotect-postgres` on port 5434 (user/pass: `seniorprotect/seniorprotect`)

**Redis:** OrbStack `quoteit-redis` on port 6379

**Schema:** `users` (Clerk VARCHAR id), `threat_checks`, `known_scams`, `trusted_sites` — see migrations for full column definitions

## Deployment

- **API:** Render.com — `render.yaml` at root; health check at `GET /health`; production URL `https://seniorprotect-api.onrender.com`
- **Mobile:** EAS — `app/eas.json`; bundle ID `net.servicevision.seniorprotect`; Apple Team `J745X8LR59`; App Store ID `6759036276`

## Environment Variables

**Server:**
`DATABASE_URL`, `REDIS_URL`, `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `RESEND_API_KEY`, `GOOGLE_SAFE_BROWSING_API_KEY`, `PHISHTANK_API_KEY`, `GOOGLE_PLACES_API_KEY`, `CORS_ORIGIN`

**App:**
`EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`

## Business Model

**Free tier** — SeniorProtect protection features (email/text/URL checking, trusted sites, alerts). This is the acquisition engine.

**Premium tier ("Your Legacy")** — $7.99/mo or $59.99/yr — adds the full Legacy memory-capture suite: daily prompted questions, voice responses (STT via Whisper), TTS question narration, AI personality synthesis, "My Story" narrative, Companion Mode, and family sharing.

See `07-LEGACY-FEATURE-SPEC.md` for the complete Legacy feature specification and `08-BUILD-ROADMAP.md` for the full milestone-by-milestone engineering roadmap (11 milestones, ~24 weeks): 100-question bank, database schema (migration 005), AI integration (Claude Haiku per-response, Claude Sonnet for profile), voice architecture (OpenAI TTS `tts-1-hd` + Whisper STT), Companion Mode design, and protection↔legacy cross-feature connection.

**Voice is first-class throughout the app** — not an accessibility add-on. TTS narrates check results, alerts, and Legacy questions. STT accepts voice input for scam checks and Legacy responses. Seniors understand conversation; they do not understand forms.

## Core Invariants

- All check results must include `ThreeQuestions` (`whoIsThisFrom`, `whatDoTheyWant`, `shouldITrust`)
- Threat levels are always `safe | caution | danger` — never any other string
- Store content hashes (SHA-256), not raw message text in `threat_checks`
- Rate limit: 100 checks/hour, 500/day per authenticated user; 10/hour unauthenticated
- `users.id` is a Clerk user ID string (`user_2abc…`), not a UUID
