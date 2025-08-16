import { Request, Response, NextFunction } from 'express';
import Redis from 'ioredis';
import { createHash } from 'crypto';
import { logger } from '../utils/logger';

interface CacheConfig {
  ttl: number;
  keyPrefix: string;
  excludeAuth?: boolean;
}

interface CacheRequest extends Request {
  user?: any;
  correlationId?: string;
  skipCache?: boolean;
}

export class CacheMiddleware {
  private redis: Redis;
  private defaultTTL = 300; // 5 minutes

  constructor() {
    this.redis = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
      db: 1, // Use db 1 for cache
      keyPrefix: 'gateway:cache:',
    });

    this.redis.on('error', (err) => {
      logger.error('Redis cache error:', err);
    });
  }

  /**
   * Create cache middleware with specific configuration
   */
  cache(config: Partial<CacheConfig> = {}) {
    const ttl = config.ttl || this.defaultTTL;
    const keyPrefix = config.keyPrefix || 'default';
    const excludeAuth = config.excludeAuth || false;

    return async (req: CacheRequest, res: Response, next: NextFunction) => {
      // Skip cache for authenticated requests if configured
      if (!excludeAuth && req.user) {
        return next();
      }

      // Skip cache if explicitly requested
      if (req.headers['cache-control'] === 'no-cache' || req.skipCache) {
        return next();
      }

      // Only cache GET requests
      if (req.method !== 'GET') {
        return next();
      }

      const cacheKey = this.generateCacheKey(req, keyPrefix);

      try {
        // Try to get from cache
        const cached = await this.redis.get(cacheKey);
        
        if (cached) {
          const data = JSON.parse(cached);
          
          // Add cache headers
          res.setHeader('x-cache', 'HIT');
          res.setHeader('x-cache-key', cacheKey);
          res.setHeader('x-cache-ttl', ttl.toString());
          
          logger.info('Cache hit', {
            key: cacheKey,
            correlationId: req.correlationId,
          });
          
          return res.json(data);
        }

        // Cache miss - continue to next middleware
        res.setHeader('x-cache', 'MISS');
        
        // Override res.json to cache the response
        const originalJson = res.json.bind(res);
        res.json = (body: any) => {
          // Only cache successful responses
          if (res.statusCode >= 200 && res.statusCode < 300) {
            this.redis.setex(cacheKey, ttl, JSON.stringify(body)).catch(err => {
              logger.error('Failed to cache response:', err);
            });
          }
          
          return originalJson(body);
        };

        next();
      } catch (error) {
        logger.error('Cache middleware error:', error);
        next(); // Continue without cache on error
      }
    };
  }

  /**
   * Generate cache key based on request
   */
  private generateCacheKey(req: CacheRequest, prefix: string): string {
    const parts = [
      prefix,
      req.path,
      req.user?.id || 'anonymous',
    ];

    // Include query parameters in key
    if (Object.keys(req.query).length > 0) {
      const sortedQuery = Object.keys(req.query)
        .sort()
        .map(key => `${key}=${req.query[key]}`)
        .join('&');
      
      const queryHash = createHash('md5').update(sortedQuery).digest('hex');
      parts.push(queryHash);
    }

    return parts.join(':');
  }

  /**
   * Invalidate cache for specific patterns
   */
  async invalidate(pattern: string): Promise<number> {
    try {
      const keys = await this.redis.keys(`gateway:cache:${pattern}*`);
      
      if (keys.length === 0) {
        return 0;
      }

      // Remove prefix from keys for deletion
      const cleanKeys = keys.map(key => key.replace('gateway:cache:', ''));
      const deleted = await this.redis.del(...cleanKeys);
      
      logger.info(`Invalidated ${deleted} cache entries for pattern: ${pattern}`);
      return deleted;
    } catch (error) {
      logger.error('Cache invalidation error:', error);
      return 0;
    }
  }

  /**
   * Clear all cache
   */
  async clearAll(): Promise<void> {
    try {
      await this.redis.flushdb();
      logger.info('All cache cleared');
    } catch (error) {
      logger.error('Failed to clear cache:', error);
    }
  }

  /**
   * Get cache statistics
   */
  async getStats(): Promise<any> {
    try {
      const info = await this.redis.info('stats');
      const dbSize = await this.redis.dbsize();
      
      return {
        size: dbSize,
        info: info.split('\n').reduce((acc, line) => {
          const [key, value] = line.split(':');
          if (key && value) {
            acc[key.trim()] = value.trim();
          }
          return acc;
        }, {} as Record<string, string>),
      };
    } catch (error) {
      logger.error('Failed to get cache stats:', error);
      return null;
    }
  }

  /**
   * Warm cache with predefined data
   */
  async warmCache(data: Array<{ key: string; value: any; ttl?: number }>) {
    try {
      const pipeline = this.redis.pipeline();
      
      for (const item of data) {
        const ttl = item.ttl || this.defaultTTL;
        pipeline.setex(
          `gateway:cache:${item.key}`,
          ttl,
          JSON.stringify(item.value)
        );
      }
      
      await pipeline.exec();
      logger.info(`Warmed cache with ${data.length} entries`);
    } catch (error) {
      logger.error('Cache warming failed:', error);
    }
  }
}

export const cacheMiddleware = new CacheMiddleware();