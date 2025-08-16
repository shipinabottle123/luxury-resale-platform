import { createClient } from 'redis';
import { createLogger } from '../utils/logger';

const logger = createLogger('redis');

export class RedisClient {
  private client: ReturnType<typeof createClient>;
  private isConnected: boolean = false;
  
  constructor(url: string) {
    this.client = createClient({ url });
    
    this.client.on('error', (err) => {
      logger.error('Redis Client Error:', err);
      this.isConnected = false;
    });
    
    this.client.on('connect', () => {
      logger.info('Redis Client Connected');
      this.isConnected = true;
    });
  }
  
  async connect(): Promise<void> {
    if (!this.isConnected) {
      await this.client.connect();
    }
  }
  
  async get(key: string): Promise<string | null> {
    return await this.client.get(key);
  }
  
  async set(key: string, value: string, ttl?: number): Promise<void> {
    if (ttl) {
      await this.client.setEx(key, ttl, value);
    } else {
      await this.client.set(key, value);
    }
  }
  
  async del(key: string): Promise<void> {
    await this.client.del(key);
  }
  
  async exists(key: string): Promise<boolean> {
    const result = await this.client.exists(key);
    return result === 1;
  }
  
  async expire(key: string, ttl: number): Promise<void> {
    await this.client.expire(key, ttl);
  }
  
  async disconnect(): Promise<void> {
    if (this.isConnected) {
      await this.client.quit();
      this.isConnected = false;
    }
  }
  
  getClient() {
    return this.client;
  }
}