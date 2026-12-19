/**
 * Rate limiters for the voice routes.
 * These are tighter than the global limiter because Whisper + TTS are expensive.
 *
 * transcribeLimit: 5 transcriptions per minute per user (Whisper is ~$0.006/min of audio)
 * ttsLimit:       20 TTS requests per minute per user (TTS is cheaper but can be abused)
 */
import rateLimit from 'express-rate-limit';
import type { Request } from 'express';

export const transcribeLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 5,
  keyGenerator: (req: Request) => `transcribe:${req.userId ?? req.ip ?? 'anon'}`,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req: Request) => req.method === 'OPTIONS',
  message: {
    error: 'TooManyRequests',
    message: 'Transcription limit reached (5 per minute). Please wait before recording again.',
    statusCode: 429,
  },
});

export const ttsLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 20,
  keyGenerator: (req: Request) => `tts:${req.userId ?? req.ip ?? 'anon'}`,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req: Request) => req.method === 'OPTIONS',
  message: {
    error: 'TooManyRequests',
    message: 'Audio playback limit reached (20 per minute). Please wait a moment.',
    statusCode: 429,
  },
});
