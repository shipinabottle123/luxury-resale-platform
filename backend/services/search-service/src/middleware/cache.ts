import { Request, Response, NextFunction } from 'express';
import { createClient } from 'redis';
import { config } from '../config';
import { logger } from '../utils/logger';
import crypto from 'crypto';

// Initialize Redis client
const redisClient = createClient({
  url: config.REDIS_URL,
});

redisClient.on('error', (err) => {
  logger.error('Redis Client Error:', err);
});

redisClient.connect().catch((err) => {
  logger.error('Failed to connect to Redis:', err);
});

// Generate cache key from request
const generateCacheKey = (req: Request): string => {
  const { originalUrl, method } = req;
  const userId = req.headers['x-user-id'] as string || 'anonymous';
  
  // Create a unique hash for the request
  const hash = crypto
    .createHash('md5')
    .update(`${method}:${originalUrl}:${userId}`)
    .digest('hex');
  
  return `cache:search:${hash}`;
};

// Cache middleware factory
export const cacheMiddleware = (ttlSeconds: number = config.REDIS_CACHE_TTL) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    // Only cache GET requests
    if (req.method !== 'GET') {
      return next();
    }
    
    // Skip cache in development mode if specified
    if (process.env.SKIP_CACHE === 'true') {
      return next();
    }
    
    const cacheKey = generateCacheKey(req);
    
    try {
      // Try to get cached response
      const cachedData = await redisClient.get(cacheKey);
      
      if (cachedData) {
        logger.info(`Cache hit for key: ${cacheKey}`);
        const data = JSON.parse(cachedData);
        
        // Add cache headers
        res.set({
          'X-Cache': 'HIT',
          'X-Cache-TTL': ttlSeconds.toString(),
        });
        
        return res.json(data);
      }
      
      // Cache miss - continue to route handler
      logger.info(`Cache miss for key: ${cacheKey}`);
      
      // Store original json method
      const originalJson = res.json.bind(res);
      
      // Override json method to cache the response
      res.json = function (data: any) {
        // Cache the response
        redisClient.setEx(cacheKey, ttlSeconds, JSON.stringify(data))
          .catch((err) => {
            logger.error('Failed to cache response:', err);
          });
        
        // Add cache headers
        res.set({
          'X-Cache': 'MISS',
          'X-Cache-TTL': ttlSeconds.toString(),
        });
        
        // Send the response
        return originalJson(data);
      };
      
      next();
    } catch (error) {
      logger.error('Cache middleware error:', error);
      // Continue without caching on error
      next();
    }
  };
};

// Clear cache for specific patterns
export const clearCache = async (pattern: string): Promise<void> => {
  try {
    const keys = await redisClient.keys(`cache:search:${pattern}`);
    
    if (keys.length > 0) {
      await Promise.all(keys.map((key) => redisClient.del(key)));
      logger.info(`Cleared ${keys.length} cache entries matching pattern: ${pattern}`);
    }
  } catch (error) {
    logger.error('Failed to clear cache:', error);
  }
};

// Clear all search cache
export const clearAllSearchCache = async (): Promise<void> => {
  try {
    const keys = await redisClient.keys('cache:search:*');
    
    if (keys.length > 0) {
      await Promise.all(keys.map((key) => redisClient.del(key)));
      logger.info(`Cleared all ${keys.length} search cache entries`);
    }
  } catch (error) {
    logger.error('Failed to clear all search cache:', error);
  }
};

// Middleware to clear cache on data mutations
export const invalidateCacheMiddleware = (patterns: string[] = ['*']) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    // Only invalidate on mutation methods
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      for (const pattern of patterns) {
        await clearCache(pattern);
      }
    }
    next();
  };
};