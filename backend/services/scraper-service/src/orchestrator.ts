import PQueue from 'p-queue';
import { config } from './config';
import { logger } from './utils/logger';

export class ScraperOrchestrator {
  private queues: Map<string, PQueue>;
  private isRunning: boolean = false;
  
  constructor() {
    this.queues = new Map();
    this.initializeQueues();
  }
  
  private initializeQueues(): void {
    // Create a queue for each platform with appropriate rate limiting
    Object.entries(config.RATE_LIMITS).forEach(([platform, rateLimit]) => {
      const queue = new PQueue({
        concurrency: config.MAX_CONCURRENT_SCRAPERS,
        interval: 60000, // 1 minute
        intervalCap: rateLimit, // requests per minute
      });
      
      this.queues.set(platform, queue);
      logger.info(`Initialized queue for ${platform} with rate limit: ${rateLimit}/min`);
    });
  }
  
  async initialize(): Promise<void> {
    this.isRunning = true;
    logger.info('Scraper orchestrator initialized');
  }
  
  async shutdown(): Promise<void> {
    this.isRunning = false;
    
    // Clear all queues
    for (const [platform, queue] of this.queues.entries()) {
      queue.clear();
      await queue.onIdle();
      logger.info(`Queue cleared for ${platform}`);
    }
    
    logger.info('Scraper orchestrator shut down');
  }
  
  getQueue(platform: string): PQueue | undefined {
    return this.queues.get(platform);
  }
  
  async addJob(platform: string, job: () => Promise<any>): Promise<any> {
    const queue = this.queues.get(platform);
    
    if (!queue) {
      throw new Error(`No queue found for platform: ${platform}`);
    }
    
    if (!this.isRunning) {
      throw new Error('Orchestrator is not running');
    }
    
    return queue.add(job);
  }
  
  getStatus(): Record<string, any> {
    const status: Record<string, any> = {
      isRunning: this.isRunning,
      platforms: {},
    };
    
    for (const [platform, queue] of this.queues.entries()) {
      status.platforms[platform] = {
        pending: queue.pending,
        size: queue.size,
      };
    }
    
    return status;
  }
}