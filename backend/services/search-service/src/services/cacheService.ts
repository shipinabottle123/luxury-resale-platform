import Redis from 'ioredis';
import { createHash } from 'crypto';
import { logger } from '../utils/logger';
import { SearchQuery, SearchResult } from './searchService';

export interface CacheOptions {
  ttl?: number;
  prefix?: string;
  compress?: boolean;
}

export interface CacheStats {
  hits: number;
  misses: number;
  hitRate: number;
  size: number;
  keys: number;
}

export class CacheService {
  private redis: Redis;
  private defaultTTL: number = 3600; // 1 hour
  private prefix: string;
  private stats: CacheStats;

  constructor(redis: Redis, prefix: string = 'search') {
    this.redis = redis;
    this.prefix = prefix;
    this.stats = {
      hits: 0,
      misses: 0,
      hitRate: 0,
      size: 0,
      keys: 0
    };

    this.startStatsCollection();
  }

  /**
   * Get cached search results
   */
  async getSearchResults(query: SearchQuery): Promise<SearchResult | null> {
    const key = this.generateCacheKey('search', query);
    
    try {
      const cached = await this.redis.get(key);
      
      if (cached) {
        this.stats.hits++;
        this.updateHitRate();
        
        logger.debug(`Cache hit for key: ${key}`);
        return JSON.parse(cached);
      }
      
      this.stats.misses++;
      this.updateHitRate();
      return null;
    } catch (error) {
      logger.error('Cache get error:', error);
      return null;
    }
  }

  /**
   * Cache search results
   */
  async setSearchResults(
    query: SearchQuery, 
    results: SearchResult, 
    ttl?: number
  ): Promise<void> {
    const key = this.generateCacheKey('search', query);
    const expiry = ttl || this.calculateTTL(query);
    
    try {
      await this.redis.setex(
        key,
        expiry,
        JSON.stringify(results)
      );
      
      logger.debug(`Cached results for key: ${key}, TTL: ${expiry}s`);
    } catch (error) {
      logger.error('Cache set error:', error);
    }
  }

  /**
   * Get cached suggestions
   */
  async getSuggestions(prefix: string, type: string): Promise<any | null> {
    const key = this.generateCacheKey('suggest', { prefix, type });
    
    try {
      const cached = await this.redis.get(key);
      
      if (cached) {
        this.stats.hits++;
        this.updateHitRate();
        return JSON.parse(cached);
      }
      
      this.stats.misses++;
      this.updateHitRate();
      return null;
    } catch (error) {
      logger.error('Suggestion cache get error:', error);
      return null;
    }
  }

  /**
   * Cache suggestions
   */
  async setSuggestions(
    prefix: string, 
    type: string, 
    suggestions: any, 
    ttl: number = 1800
  ): Promise<void> {
    const key = this.generateCacheKey('suggest', { prefix, type });
    
    try {
      await this.redis.setex(
        key,
        ttl,
        JSON.stringify(suggestions)
      );
    } catch (error) {
      logger.error('Suggestion cache set error:', error);
    }
  }

  /**
   * Get cached facets
   */
  async getFacets(category?: string): Promise<any | null> {
    const key = this.generateCacheKey('facets', { category });
    
    try {
      const cached = await this.redis.get(key);
      return cached ? JSON.parse(cached) : null;
    } catch (error) {
      logger.error('Facets cache get error:', error);
      return null;
    }
  }

  /**
   * Cache facets
   */
  async setFacets(facets: any, category?: string, ttl: number = 3600): Promise<void> {
    const key = this.generateCacheKey('facets', { category });
    
    try {
      await this.redis.setex(
        key,
        ttl,
        JSON.stringify(facets)
      );
    } catch (error) {
      logger.error('Facets cache set error:', error);
    }
  }

  /**
   * Warm up cache with popular searches
   */
  async warmupCache(popularQueries: string[]): Promise<void> {
    logger.info(`Warming up cache with ${popularQueries.length} popular queries`);
    
    // This would typically call the search service
    // and cache the results for popular queries
    for (const query of popularQueries) {
      const key = this.generateCacheKey('warmup', { text: query });
      
      try {
        // Check if already cached
        const exists = await this.redis.exists(key);
        if (!exists) {
          // In production, this would fetch real results
          await this.redis.setex(
            key,
            7200, // 2 hours for popular queries
            JSON.stringify({ warmed: true, query })
          );
        }
      } catch (error) {
        logger.error(`Failed to warmup query: ${query}`, error);
      }
    }
    
    logger.info('Cache warmup completed');
  }

  /**
   * Invalidate cache entries
   */
  async invalidate(pattern?: string): Promise<number> {
    try {
      const searchPattern = pattern 
        ? `${this.prefix}:${pattern}*`
        : `${this.prefix}:*`;
      
      const keys = await this.redis.keys(searchPattern);
      
      if (keys.length > 0) {
        const deleted = await this.redis.del(...keys);
        logger.info(`Invalidated ${deleted} cache entries`);
        return deleted;
      }
      
      return 0;
    } catch (error) {
      logger.error('Cache invalidation error:', error);
      return 0;
    }
  }

  /**
   * Invalidate specific item cache
   */
  async invalidateItem(itemId: string): Promise<void> {
    try {
      // Invalidate all caches that might contain this item
      const patterns = [
        `*:${itemId}:*`,
        `*brand:${itemId}*`,
        `*category:${itemId}*`
      ];
      
      for (const pattern of patterns) {
        await this.invalidate(pattern);
      }
    } catch (error) {
      logger.error(`Failed to invalidate item ${itemId}:`, error);
    }
  }

  /**
   * Get cache statistics
   */
  async getStats(): Promise<CacheStats> {
    try {
      const keys = await this.redis.keys(`${this.prefix}:*`);
      this.stats.keys = keys.length;
      
      // Estimate cache size
      if (keys.length > 0) {
        const sample = keys.slice(0, Math.min(100, keys.length));
        let totalSize = 0;
        
        for (const key of sample) {
          const size = await this.redis.strlen(key);
          totalSize += size;
        }
        
        this.stats.size = Math.round((totalSize / sample.length) * keys.length);
      }
      
      return { ...this.stats };
    } catch (error) {
      logger.error('Failed to get cache stats:', error);
      return this.stats;
    }
  }

  /**
   * Set cache entry with tags for invalidation
   */
  async setWithTags(
    key: string, 
    value: any, 
    tags: string[], 
    ttl: number = 3600
  ): Promise<void> {
    const fullKey = `${this.prefix}:${key}`;
    
    try {
      // Store the value
      await this.redis.setex(fullKey, ttl, JSON.stringify(value));
      
      // Store tags for this key
      for (const tag of tags) {
        const tagKey = `${this.prefix}:tag:${tag}`;
        await this.redis.sadd(tagKey, fullKey);
        await this.redis.expire(tagKey, ttl);
      }
    } catch (error) {
      logger.error('Failed to set cache with tags:', error);
    }
  }

  /**
   * Invalidate all entries with a specific tag
   */
  async invalidateByTag(tag: string): Promise<number> {
    const tagKey = `${this.prefix}:tag:${tag}`;
    
    try {
      const keys = await this.redis.smembers(tagKey);
      
      if (keys.length > 0) {
        const deleted = await this.redis.del(...keys);
        await this.redis.del(tagKey);
        
        logger.info(`Invalidated ${deleted} entries with tag: ${tag}`);
        return deleted;
      }
      
      return 0;
    } catch (error) {
      logger.error(`Failed to invalidate tag ${tag}:`, error);
      return 0;
    }
  }

  /**
   * Generate cache key from query
   */
  private generateCacheKey(type: string, data: any): string {
    const normalized = this.normalizeQuery(data);
    const hash = createHash('md5')
      .update(JSON.stringify(normalized))
      .digest('hex');
    
    return `${this.prefix}:${type}:${hash}`;
  }

  /**
   * Normalize query for consistent caching
   */
  private normalizeQuery(query: any): any {
    if (!query) return {};
    
    const normalized: any = {};
    
    // Sort object keys for consistent hashing
    const keys = Object.keys(query).sort();
    
    for (const key of keys) {
      const value = query[key];
      
      if (value === null || value === undefined) {
        continue;
      }
      
      if (Array.isArray(value)) {
        normalized[key] = value.sort();
      } else if (typeof value === 'object') {
        normalized[key] = this.normalizeQuery(value);
      } else {
        normalized[key] = value;
      }
    }
    
    return normalized;
  }

  /**
   * Calculate TTL based on query characteristics
   */
  private calculateTTL(query: SearchQuery): number {
    // Shorter TTL for queries with filters (more dynamic)
    if (query.filters && Object.keys(query.filters).length > 0) {
      return 1800; // 30 minutes
    }
    
    // Longer TTL for simple text searches
    if (query.text && !query.filters) {
      return 7200; // 2 hours
    }
    
    // Default TTL
    return this.defaultTTL;
  }

  /**
   * Update hit rate statistics
   */
  private updateHitRate(): void {
    const total = this.stats.hits + this.stats.misses;
    if (total > 0) {
      this.stats.hitRate = (this.stats.hits / total) * 100;
    }
  }

  /**
   * Start periodic statistics collection
   */
  private startStatsCollection(): void {
    setInterval(async () => {
      await this.getStats();
      
      // Log stats periodically
      if (this.stats.hits + this.stats.misses > 0) {
        logger.info('Cache statistics:', {
          hitRate: `${this.stats.hitRate.toFixed(2)}%`,
          hits: this.stats.hits,
          misses: this.stats.misses,
          keys: this.stats.keys,
          size: `${(this.stats.size / 1024).toFixed(2)} KB`
        });
      }
      
      // Reset counters every hour
      if (this.stats.hits + this.stats.misses > 10000) {
        this.stats.hits = 0;
        this.stats.misses = 0;
      }
    }, 60000); // Every minute
  }

  /**
   * Implement cache-aside pattern
   */
  async getOrSet<T>(
    key: string,
    fetcher: () => Promise<T>,
    ttl: number = 3600
  ): Promise<T> {
    const fullKey = `${this.prefix}:${key}`;
    
    try {
      // Try to get from cache
      const cached = await this.redis.get(fullKey);
      
      if (cached) {
        this.stats.hits++;
        this.updateHitRate();
        return JSON.parse(cached);
      }
      
      // Cache miss - fetch data
      this.stats.misses++;
      this.updateHitRate();
      
      const data = await fetcher();
      
      // Cache the result
      await this.redis.setex(fullKey, ttl, JSON.stringify(data));
      
      return data;
    } catch (error) {
      logger.error('Cache-aside error:', error);
      // Fallback to fetcher on error
      return fetcher();
    }
  }

  /**
   * Implement write-through caching
   */
  async writeThrough<T>(
    key: string,
    data: T,
    writer: (data: T) => Promise<void>,
    ttl: number = 3600
  ): Promise<void> {
    const fullKey = `${this.prefix}:${key}`;
    
    try {
      // Write to backend first
      await writer(data);
      
      // Then update cache
      await this.redis.setex(fullKey, ttl, JSON.stringify(data));
    } catch (error) {
      logger.error('Write-through error:', error);
      throw error;
    }
  }

  /**
   * Implement cache refresh
   */
  async refresh(key: string, fetcher: () => Promise<any>, ttl?: number): Promise<void> {
    const fullKey = `${this.prefix}:${key}`;
    
    try {
      const data = await fetcher();
      const expiry = ttl || this.defaultTTL;
      
      await this.redis.setex(fullKey, expiry, JSON.stringify(data));
      
      logger.debug(`Refreshed cache for key: ${fullKey}`);
    } catch (error) {
      logger.error(`Failed to refresh cache for key ${fullKey}:`, error);
    }
  }

  /**
   * Batch get multiple cache entries
   */
  async mget(keys: string[]): Promise<(any | null)[]> {
    if (keys.length === 0) return [];
    
    const fullKeys = keys.map(k => `${this.prefix}:${k}`);
    
    try {
      const values = await this.redis.mget(...fullKeys);
      
      return values.map(v => {
        if (v) {
          this.stats.hits++;
          return JSON.parse(v);
        }
        this.stats.misses++;
        return null;
      });
    } catch (error) {
      logger.error('Batch get error:', error);
      return keys.map(() => null);
    }
  }

  /**
   * Batch set multiple cache entries
   */
  async mset(entries: Array<{ key: string; value: any; ttl?: number }>): Promise<void> {
    if (entries.length === 0) return;
    
    const pipeline = this.redis.pipeline();
    
    for (const entry of entries) {
      const fullKey = `${this.prefix}:${entry.key}`;
      const ttl = entry.ttl || this.defaultTTL;
      
      pipeline.setex(fullKey, ttl, JSON.stringify(entry.value));
    }
    
    try {
      await pipeline.exec();
    } catch (error) {
      logger.error('Batch set error:', error);
    }
  }
}