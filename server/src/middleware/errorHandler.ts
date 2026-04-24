import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError.js';
import { ZodError } from 'zod';
import { captureException } from '../utils/sentry.js';

export function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    // 4xx client errors don't need Sentry — expected behavior
    return res.status(err.statusCode).json({
      error: err.name,
      message: err.message,
      statusCode: err.statusCode,
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'ValidationError',
      message: err.errors.map((e) => e.message).join(', '),
      statusCode: 400,
    });
  }

  // Unexpected 5xx errors — capture to Sentry
  captureException(err, {
    userId: req.userId,
    method: req.method,
    path: req.path,
  });

  console.error('Unhandled error:', err);
  res.status(500).json({
    error: 'InternalError',
    message: 'Something went wrong. Please try again.',
    statusCode: 500,
  });
}
