import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requirePremium } from '../middleware/requirePremium.js';
import {
  createLegacyResponseSchema,
  updateLegacyResponseSchema,
  createShareTokenSchema,
} from '@senior-protect/shared';
import {
  getNextQuestion,
  getQuestionById,
  getOrCreateSession,
  seedLegacyQuestions,
} from '../services/legacy/questionService.js';
import {
  saveResponse,
  updateResponse,
  getUserResponses,
  getResponseById,
} from '../services/legacy/responseService.js';
import {
  createShareToken,
  getUserShareTokens,
  deleteShareToken,
  resolveShareToken,
} from '../services/legacy/shareTokenService.js';
import {
  generatePersonalityProfile,
  getPersonalityProfile,
} from '../services/legacy/aiEnrichment.js';
import { generateMemoryPdf } from '../services/legacy/pdfService.js';

const router = Router();

// ── Admin: seed questions (server-only, no auth guard needed beyond deploy context)
router.post('/admin/seed-questions', async (_req, res, next) => {
  try {
    const result = await seedLegacyQuestions();
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ── Session & next question ────────────────────────────────────────────────
router.get('/session', requireAuth, requirePremium, async (req, res, next) => {
  try {
    const session = await getOrCreateSession(req.userId!);
    const next_ = await getNextQuestion(req.userId!);
    res.json({ session, nextQuestion: next_ });
  } catch (err) {
    next(err);
  }
});

router.get('/question/next', requireAuth, requirePremium, async (req, res, next) => {
  try {
    const question = await getNextQuestion(req.userId!);
    if (!question) {
      res.status(404).json({ error: 'NoMoreQuestions', message: 'You have answered all available questions!' });
      return;
    }
    res.json(question);
  } catch (err) {
    next(err);
  }
});

router.get('/question/:id', requireAuth, requirePremium, async (req, res, next) => {
  try {
    const id = parseInt(req.params["id"] as string, 10);
    if (isNaN(id)) {
      res.status(400).json({ error: 'BadRequest', message: 'Invalid question ID' });
      return;
    }
    const question = await getQuestionById(id);
    if (!question) {
      res.status(404).json({ error: 'NotFound', message: 'Question not found' });
      return;
    }
    res.json(question);
  } catch (err) {
    next(err);
  }
});

// ── Responses ─────────────────────────────────────────────────────────────
router.get('/responses', requireAuth, requirePremium, async (req, res, next) => {
  try {
    const responses = await getUserResponses(req.userId!);
    res.json(responses);
  } catch (err) {
    next(err);
  }
});

router.post('/responses', requireAuth, requirePremium, async (req, res, next) => {
  try {
    const input = createLegacyResponseSchema.parse(req.body);

    // Ensure question exists
    const question = await getQuestionById(input.questionId);
    if (!question) {
      res.status(404).json({ error: 'NotFound', message: 'Question not found' });
      return;
    }

    // Ensure session exists
    await getOrCreateSession(req.userId!);

    const response = await saveResponse(req.userId!, input);
    res.status(201).json(response);
  } catch (err) {
    next(err);
  }
});

router.get('/responses/:id', requireAuth, requirePremium, async (req, res, next) => {
  try {
    const id = parseInt(req.params["id"] as string, 10);
    if (isNaN(id)) {
      res.status(400).json({ error: 'BadRequest', message: 'Invalid response ID' });
      return;
    }
    const response = await getResponseById(req.userId!, id);
    if (!response) {
      res.status(404).json({ error: 'NotFound', message: 'Response not found' });
      return;
    }
    res.json(response);
  } catch (err) {
    next(err);
  }
});

router.patch('/responses/:id', requireAuth, requirePremium, async (req, res, next) => {
  try {
    const id = parseInt(req.params["id"] as string, 10);
    if (isNaN(id)) {
      res.status(400).json({ error: 'BadRequest', message: 'Invalid response ID' });
      return;
    }
    const input = updateLegacyResponseSchema.parse(req.body);
    const response = await updateResponse(req.userId!, id, input);
    if (!response) {
      res.status(404).json({ error: 'NotFound', message: 'Response not found' });
      return;
    }
    res.json(response);
  } catch (err) {
    next(err);
  }
});

// ── Share tokens ──────────────────────────────────────────────────────────
router.get('/share-tokens', requireAuth, requirePremium, async (req, res, next) => {
  try {
    const tokens = await getUserShareTokens(req.userId!);
    res.json(tokens);
  } catch (err) {
    next(err);
  }
});

router.post('/share-tokens', requireAuth, requirePremium, async (req, res, next) => {
  try {
    const input = createShareTokenSchema.parse(req.body);
    const token = await createShareToken(req.userId!, input);
    res.status(201).json(token);
  } catch (err) {
    next(err);
  }
});

router.delete('/share-tokens/:id', requireAuth, requirePremium, async (req, res, next) => {
  try {
    const id = parseInt(req.params["id"] as string, 10);
    if (isNaN(id)) {
      res.status(400).json({ error: 'BadRequest', message: 'Invalid token ID' });
      return;
    }
    const deleted = await deleteShareToken(req.userId!, id);
    if (!deleted) {
      res.status(404).json({ error: 'NotFound', message: 'Share token not found' });
      return;
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

// ── Personality profile ───────────────────────────────────────────────────

router.get('/profile', requireAuth, requirePremium, async (req, res, next) => {
  try {
    const data = await getPersonalityProfile(req.userId!);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.post('/profile/generate', requireAuth, requirePremium, async (req, res, next) => {
  try {
    const { responsesWithText } = await getPersonalityProfile(req.userId!);

    if (responsesWithText < 5) {
      res.status(422).json({
        error: 'InsufficientData',
        message: `You need at least 5 substantive answers to generate a profile. You have ${responsesWithText} so far.`,
        responsesWithText,
      });
      return;
    }

    const profile = await generatePersonalityProfile(req.userId!);
    if (!profile) {
      res.status(503).json({
        error: 'GenerationFailed',
        message: 'Could not generate profile right now. Please try again in a moment.',
      });
      return;
    }

    res.json({ profile, responsesWithText });
  } catch (err) {
    next(err);
  }
});

// ── PDF export ───────────────────────────────────────────────────────────────

router.post('/export/pdf', requireAuth, requirePremium, async (req, res, next) => {
  try {
    const responsesResult = await import('../config/database.js').then(({ query }) =>
      query(
        `SELECT r.response_text, q.question_text, q.category,
                r.ai_summary, r.emotional_tone, r.responded_at
         FROM legacy_responses r
         JOIN legacy_questions q ON q.id = r.question_id
         WHERE r.user_id = $1
           AND r.is_private = FALSE
           AND r.response_text IS NOT NULL
           AND length(trim(r.response_text)) >= 10
         ORDER BY q.display_order ASC`,
        [req.userId!]
      )
    );

    const ownerResult = await import('../config/database.js').then(({ query }) =>
      query(`SELECT display_name FROM users WHERE id = $1`, [req.userId!])
    );

    const memories = responsesResult.rows as {
      question_text: string; category: string; response_text: string | null;
      ai_summary: string | null; emotional_tone: string | null; responded_at: string;
    }[];

    if (memories.length === 0) {
      res.status(422).json({ error: 'NoContent', message: 'You have no sharable memories yet.' });
      return;
    }

    const ownerName = (ownerResult.rows[0]?.display_name as string) || '';
    const pdfBuffer = await generateMemoryPdf(ownerName, memories);

    const filename = `${(ownerName || 'My-Story').replace(/\s+/g, '-')}-Story.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
});

// ── Public: view shared story (no auth required) ──────────────────────────
router.get('/shared/:token', async (req, res, next) => {
  try {
    const result = await resolveShareToken(req.params.token);
    if (!result) {
      res.status(404).json({ error: 'NotFound', message: 'This story link is not valid or has expired.' });
      return;
    }
    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
