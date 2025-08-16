import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import { createClient } from 'redis';
import { config } from '../config';
import { logger } from '../utils/logger';

// Create Redis client
const redisClient = createClient({
  url: config.REDIS_URL,
});

redisClient.on('error', (err) => {
  logger.error('Redis Client Error:', err);
});

redisClient.connect().catch((err) => {
  logger.error('Failed to connect to Redis:', err);
});

// Create rate limiter with Redis store for distributed rate limiting
export const rateLimiter = rateLimit({
  store: new RedisStore({
    // Pass the Redis client functions directly
    sendCommand: async (...args: string[]) => {
      const command = args[0];
      const commandArgs = args.slice(1);
      return await (redisClient as any).sendCommand([command, ...commandArgs]);
    },
    prefix: 'rate-limit:',
  }),
  windowMs: config.RATE_LIMIT_WINDOW_MS,
  max: config.RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: 'Too many requests',
      message: 'Please try again later',
      retryAfter: Math.ceil(config.RATE_LIMIT_WINDOW_MS / 1000),
    });
  },
  skip: (req) => {
    // Skip rate limiting for health checks
    return req.path === '/health';
  },
});

// Create stricter rate limiter for auth endpoints
export const authRateLimiter = rateLimit({
  store: new RedisStore({
    sendCommand: async (...args: string[]) => {
      const command = args[0];
      const commandArgs = args.slice(1);
      return await (redisClient as any).sendCommand([command, ...commandArgs]);
    },
    prefix: 'auth-rate-limit:',
  }),
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 requests per window
  skipSuccessfulRequests: true,
});