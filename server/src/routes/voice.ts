import { Router } from 'express';
import { randomUUID } from 'crypto';
import { mkdir, writeFile, readdir, stat, unlink } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import OpenAI, { toFile } from 'openai';
import { requireAuth } from '../middleware/auth.js';
import { requirePremium } from '../middleware/requirePremium.js';
import { transcribeLimit, ttsLimit } from '../middleware/voiceRateLimiter.js';
import { env } from '../config/env.js';

const router = Router();

// Audio TTS cache directory — served as static files at /audio/tts/
const __dirname = dirname(fileURLToPath(import.meta.url));
const ttsDir = join(__dirname, '..', '..', '..', 'audio', 'tts');

const VALID_VOICES = ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'] as const;
type TtsVoice = (typeof VALID_VOICES)[number];

// Memory storage — audio files are held in memory only for transcription
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB — Whisper's max
  fileFilter: (_req, file, cb) => {
    const allowed = ['audio/m4a', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/webm', 'audio/ogg'];
    if (allowed.includes(file.mimetype) || file.originalname.match(/\.(m4a|mp3|mp4|wav|webm|ogg)$/i)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported audio format'));
    }
  },
});

/** Remove TTS cache files older than 1 hour (fire-and-forget) */
async function cleanupOldTtsFiles(): Promise<void> {
  try {
    const files = await readdir(ttsDir).catch(() => [] as string[]);
    const cutoff = Date.now() - 60 * 60 * 1000;
    for (const file of files) {
      if (!file.endsWith('.mp3')) continue;
      const filePath = join(ttsDir, file);
      const s = await stat(filePath).catch(() => null);
      if (s && s.mtimeMs < cutoff) {
        await unlink(filePath).catch(() => {});
      }
    }
  } catch {
    // Always silent — cleanup must not affect requests
  }
}

/**
 * POST /api/v1/voice/transcribe
 * Multipart form: field `audio` containing the audio file
 * Returns: { text: string }
 */
router.post('/transcribe', requireAuth, requirePremium, transcribeLimit, upload.single('audio'), async (req, res, next) => {
  if (!req.file) {
    res.status(400).json({ error: 'BadRequest', message: 'No audio file provided' });
    return;
  }

  if (!env.openAiApiKey) {
    res.status(503).json({ error: 'ServiceUnavailable', message: 'Transcription service not configured' });
    return;
  }

  try {
    const openai = new OpenAI({ apiKey: env.openAiApiKey });

    // Whisper requires a File-like object — toFile wraps the Buffer
    const audioFile = await toFile(
      req.file.buffer,
      req.file.originalname || 'recording.m4a',
      { type: req.file.mimetype || 'audio/m4a' }
    );

    const transcription = await openai.audio.transcriptions.create({
      model: 'whisper-1',
      file: audioFile,
      language: 'en',
      response_format: 'text',
    });

    res.json({ text: transcription });
  } catch (err: any) {
    if (err.status === 400) {
      res.status(400).json({ error: 'TranscriptionFailed', message: 'Could not transcribe audio. Please try again.' });
    } else {
      next(err);
    }
  }
});

/**
 * POST /api/v1/voice/speak
 * Body: { text: string, voice?: string, speed?: number }
 * Generates TTS audio, saves to /audio/tts/{uuid}.mp3, returns { url: string }
 * The URL is accessible without auth via the static /audio route.
 */
router.post('/speak', requireAuth, ttsLimit, async (req, res, next) => {
  const { text, voice: voiceInput = 'onyx', speed: speedInput = 0.9 } = req.body ?? {};

  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    res.status(400).json({ error: 'BadRequest', message: 'text is required' });
    return;
  }

  if (!env.openAiApiKey) {
    res.status(503).json({ error: 'ServiceUnavailable', message: 'Voice service not configured' });
    return;
  }

  const voice: TtsVoice = VALID_VOICES.includes(voiceInput as TtsVoice) ? (voiceInput as TtsVoice) : 'onyx';
  const speed = Math.min(Math.max(Number(speedInput) || 0.9, 0.25), 4.0);
  const truncated = text.slice(0, 4000);

  try {
    await mkdir(ttsDir, { recursive: true });

    const filename = `${randomUUID()}.mp3`;
    const filePath = join(ttsDir, filename);

    const openai = new OpenAI({ apiKey: env.openAiApiKey });
    const mp3Response = await openai.audio.speech.create({
      model: 'tts-1',
      voice,
      input: truncated,
      speed,
    });

    const buffer = Buffer.from(await mp3Response.arrayBuffer());
    await writeFile(filePath, buffer);

    // Clean up old TTS files (fire-and-forget)
    cleanupOldTtsFiles().catch(() => {});

    res.json({ url: `/audio/tts/${filename}` });
  } catch (err) {
    next(err);
  }
});

export default router;
