import { Request, Response, NextFunction } from 'express';
import { getUserSubscription } from '../services/subscription/subscriptionService.js';
import { AppError } from '../utils/AppError.js';

export async function requirePremium(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.userId) {
      return next(new AppError('Authentication required', 401));
    }

    const status = await getUserSubscription(req.userId);

    if (!status.isPremium) {
      return res.status(402).json({
        error: 'PremiumRequired',
        message: 'This feature requires a SeniorProtect Legacy subscription.',
        upgradeUrl: 'seniorprotect://upgrade',
        statusCode: 402,
      });
    }

    next();
  } catch (err) {
    next(err);
  }
}
