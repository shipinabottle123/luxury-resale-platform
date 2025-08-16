import rateLimit from 'express-rate-limit';
import { Request, Response } from 'express';

interface RateLimitOptions {
  windowMs?: number;
  max?: number;
  message?: string;
  skipSuccessfulRequests?: boolean;
}

export const rateLimiter = (options: RateLimitOptions = {}) => {
  return rateLimit({
    windowMs: options.windowMs || 60 * 1000, // 1 minute default
    max: options.max || 100, // 100 requests per window default
    message: options.message || 'Too many requests, please try again later',
    skipSuccessfulRequests: options.skipSuccessfulRequests || false,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req: Request, res: Response) => {
      res.status(429).json({
        success: false,
        error: options.message || 'Too many requests',
        retryAfter: req.rateLimit?.resetTime,
      });
    },
  });
};

// Specific rate limiters for different endpoints
export const strictRateLimit = rateLimiter({
  windowMs: 60 * 1000,
  max: 10,
  message: 'Too many attempts, please try again later',
});

export const apiRateLimit = rateLimiter({
  windowMs: 60 * 1000,
  max: 100,
});

export const webhookRateLimit = rateLimiter({
  windowMs: 60 * 1000,
  max: 1000,
});