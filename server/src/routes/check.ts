import { Router, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import {
  checkEmailSchema,
  checkTextSchema,
  checkUrlSchema,
  checkPhoneSchema,
} from '@senior-protect/shared';
import {
  CheckResult,
  ContentType,
  ThreatLevel,
} from '@senior-protect/shared';
import { requireAuth } from '../middleware/auth.js';
import { analyzeContent } from '../services/analysis/engine.js';
import { query } from '../config/database.js';
import { sendDangerAlertEmail } from '../services/email/emailService.js';

const router = Router();

router.post('/email', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = checkEmailSchema.parse(req.body);
    const result = await analyzeContent(ContentType.Email, input.content, input.metadata, req.userId);
    await storeCheck(req.userId!, result);
    notifyIfDanger(req, result, 'email');
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/text', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = checkTextSchema.parse(req.body);
    const result = await analyzeContent(ContentType.Text, input.content, input.metadata, req.userId);
    await storeCheck(req.userId!, result);
    notifyIfDanger(req, result, 'text message');
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/url', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = checkUrlSchema.parse(req.body);
    const result = await analyzeContent(ContentType.Url, input.content, input.metadata, req.userId);
    await storeCheck(req.userId!, result);
    notifyIfDanger(req, result, 'URL');
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Phase 1 stub: returns caution with guidance. Phase 2: Twilio Lookup integration.
router.post('/phone', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = checkPhoneSchema.parse(req.body);
    const result: CheckResult = {
      id: randomUUID(),
      contentType: ContentType.Text, // closest available type
      threatLevel: ThreatLevel.Caution,
      score: 0.4,
      confidence: 0.3,
      signals: [],
      summary:
        'Phone number checking is coming soon. In the meantime, you can look up this number at ftc.gov/phones to see if others have reported it.',
      threeQuestions: {
        whoIsThisFrom: {
          summary: 'Unknown caller',
          detail: 'We cannot automatically verify who owns this phone number yet.',
          trustIndicator: ThreatLevel.Caution,
        },
        whatDoTheyWant: {
          summary: 'Unknown',
          detail: 'We cannot determine intent from a phone number alone.',
          trustIndicator: ThreatLevel.Caution,
        },
        shouldITrust: {
          summary: 'Let it go to voicemail first',
          detail:
            "If you don't recognize the number, let it go to voicemail. Legitimate callers leave messages. Scammers usually don't.",
          trustIndicator: ThreatLevel.Caution,
        },
      },
      checkedAt: new Date().toISOString(),
    };
    await storeCheck(req.userId!, result);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

async function storeCheck(userId: string, result: CheckResult): Promise<void> {
  await query(
    `INSERT INTO threat_checks
       (user_id, content_type, content_hash, threat_level, score, confidence, signals, three_questions, summary)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      userId,
      result.contentType,
      result.id, // SHA-256 content hash (from engine) or UUID (for phone stub)
      result.threatLevel,
      result.score,
      result.confidence,
      JSON.stringify(result.signals),
      JSON.stringify(result.threeQuestions),
      result.summary,
    ]
  );
}

function notifyIfDanger(req: Request, result: CheckResult, contentType: string): void {
  if (result.threatLevel === 'danger' && req.userEmail) {
    sendDangerAlertEmail(
      req.userEmail,
      req.userDisplayName ?? 'there',
      result.summary || 'This content was flagged as dangerous.',
      contentType
    ).catch((err) => {
      console.error('[check] Danger alert email failed:', err);
    });
  }
}

export default router;
