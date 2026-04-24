/**
 * generateQuestionAudio.ts
 *
 * Generates TTS audio for every active legacy question using OpenAI tts-1-hd.
 * Idempotent: skips questions that already have an audio file on disk.
 * Run manually: npx tsx server/scripts/generateQuestionAudio.ts
 *
 * Requires OPENAI_API_KEY in .env
 * Output: server/audio/questions/q{id}.mp3
 * DB: updates legacy_questions.audio_asset_path to /audio/questions/q{id}.mp3
 */

import { writeFile, mkdir, access } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import OpenAI from 'openai';
import { pool, query } from '../src/config/database.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const AUDIO_DIR = join(__dirname, '..', 'audio', 'questions');
const VOICE = 'onyx' as const; // Deep, warm — feels like a wise friend
const MODEL = 'tts-1-hd' as const;
const DELAY_MS = 1200; // Stay under OpenAI rate limits

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

  await mkdir(AUDIO_DIR, { recursive: true });

  const result = await query(
    `SELECT id, question_text, audio_asset_path FROM legacy_questions WHERE is_active = TRUE ORDER BY display_order`
  );

  const questions = result.rows;
  console.log(`Processing ${questions.length} questions...`);

  let generated = 0;
  let skipped = 0;
  let failed = 0;

  for (const q of questions) {
    const filename = `q${q.id}.mp3`;
    const filepath = join(AUDIO_DIR, filename);
    const dbPath = `/audio/questions/${filename}`;

    // Skip if file already exists on disk
    try {
      await access(filepath);
      if (q.audio_asset_path === dbPath) {
        skipped++;
        continue;
      }
      // File exists but DB not updated — just update DB
      await query(`UPDATE legacy_questions SET audio_asset_path = $1 WHERE id = $2`, [dbPath, q.id]);
      skipped++;
      continue;
    } catch {
      // File does not exist — generate it
    }

    try {
      process.stdout.write(`  Q${q.id}: Generating... `);

      const mp3 = await openai.audio.speech.create({
        model: MODEL,
        voice: VOICE,
        input: q.question_text,
        response_format: 'mp3',
        speed: 0.9, // Slightly slower for seniors
      });

      const buffer = Buffer.from(await mp3.arrayBuffer());
      await writeFile(filepath, buffer);

      await query(`UPDATE legacy_questions SET audio_asset_path = $1 WHERE id = $2`, [dbPath, q.id]);

      process.stdout.write(`done (${Math.round(buffer.length / 1024)}KB)\n`);
      generated++;

      await sleep(DELAY_MS);
    } catch (err: any) {
      process.stdout.write(`FAILED: ${err.message}\n`);
      failed++;
    }
  }

  console.log(`\nDone: ${generated} generated, ${skipped} skipped, ${failed} failed`);
  await pool.end();
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
