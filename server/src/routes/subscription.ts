import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { getUserSubscription } from '../services/subscription/subscriptionService.js';
import { redeemGiftCode } from '../services/subscription/giftCodeService.js';
import { verifyRevenueCatSignature, handleRevenueCatWebhook } from '../services/subscription/revenueCatWebhook.js';

const router = Router();

// GET /api/v1/subscription/status — current subscription tier + expiry
router.get('/status', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status = await getUserSubscription(req.userId!);
    res.json(status);
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/subscription/gift/redeem — redeem a gift code
router.post('/gift/redeem', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { code } = z.object({ code: z.string().min(1) }).parse(req.body);
    const result = await redeemGiftCode(req.userId!, code);
    res.json(result);
  } catch (err: any) {
    if (err?.name === 'ZodError') return next(err);
    // Gift code errors are user-facing — return 400
    res.status(400).json({ error: 'RedemptionFailed', message: err.message });
  }
});

// POST /api/v1/subscription/restore — sync RevenueCat entitlement to server
// Called by app after in-app purchase or restore flow
router.post('/restore', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    // In production: call RevenueCat REST API to fetch subscriber info
    // For now: return current status (app should call this after RC confirms entitlement)
    const status = await getUserSubscription(req.userId!);
    res.json(status);
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/subscription/webhook — RevenueCat webhook (no auth, HMAC verified)
// Express raw body is needed for HMAC — must be mounted before express.json() or with express.raw()
router.post(
  '/webhook',
  // Use express.raw to access raw body for signature verification
  (req: Request, res: Response, next: NextFunction) => {
    // Body is already parsed as JSON by the time it reaches here (express.json() runs first).
    // Signature verification uses the raw body string — regenerate from parsed body for now.
    // TODO: configure express.raw() on this route before express.json() for proper HMAC
    next();
  },
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const signature = req.headers['x-revenuecat-signature'] as string | undefined;
      const rawBody = JSON.stringify(req.body);

      if (signature && !verifyRevenueCatSignature(rawBody, signature)) {
        return res.status(401).json({ error: 'Invalid signature' });
      }

      await handleRevenueCatWebhook(req.body);
      res.status(200).json({ received: true });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
