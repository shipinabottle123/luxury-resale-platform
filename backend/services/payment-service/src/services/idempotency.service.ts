import Redis from 'ioredis';
import { config } from '../config';
import { logger } from '../utils/logger';

export class IdempotencyService {
  private redis: Redis;
  private readonly TTL = 86400; // 24 hours in seconds

  constructor() {
    this.redis = new Redis(config.redis.url);
    
    this.redis.on('error', (error) => {
      logger.error('Redis connection error', error);
    });
    
    this.redis.on('connect', () => {
      logger.info('Connected to Redis for idempotency');
    });
  }

  async checkIdempotency(key: string): Promise<string | null> {
    try {
      const idempotencyKey = this.getRedisKey(key);
      const transactionId = await this.redis.get(idempotencyKey);
      
      if (transactionId) {
        logger.info('Idempotent request detected', { key, transactionId });
      }
      
      return transactionId;
    } catch (error) {
      logger.error('Failed to check idempotency', error);
      // Don't fail the request if Redis is down
      return null;
    }
  }

  async setIdempotency(key: string, transactionId: string): Promise<void> {
    try {
      const idempotencyKey = this.getRedisKey(key);
      await this.redis.setex(idempotencyKey, this.TTL, transactionId);
      
      logger.info('Idempotency key stored', { key, transactionId });
    } catch (error) {
      logger.error('Failed to set idempotency', error);
      // Don't fail the request if Redis is down
    }
  }

  async deleteIdempotency(key: string): Promise<void> {
    try {
      const idempotencyKey = this.getRedisKey(key);
      await this.redis.del(idempotencyKey);
      
      logger.info('Idempotency key deleted', { key });
    } catch (error) {
      logger.error('Failed to delete idempotency', error);
    }
  }

  private getRedisKey(key: string): string {
    return `idempotency:payment:${key}`;
  }

  async disconnect(): Promise<void> {
    await this.redis.quit();
  }
}