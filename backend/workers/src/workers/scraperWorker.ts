import axios from 'axios';
import Redis from 'ioredis';
import { BaseWorker } from './baseWorker';
import { Job, queueManager } from '../queue/queueManager';
import { config } from '../config';
import { logger } from '../utils/logger';

interface ScraperJob {
  platform: string;
  searchQuery?: string;
  url?: string;
  filters?: any;
  page?: number;
  maxPages?: number;
}

interface PlatformRules {
  canScrape: boolean;
  rateLimit: number; // requests per minute
  userAgent?: string;
  requiresAuth?: boolean;
  apiAvailable?: boolean;
  apiEndpoint?: string;
}

export class ScraperWorker extends BaseWorker {
  private redis: Redis;
  private platformRules: Map<string, PlatformRules> = new Map();
  private rateLimiters: Map<string, any> = new Map();

  constructor() {
    super({
      queueName: 'scraper.process',
      concurrency: 3,
      maxRetries: 5,
      timeout: 60000,
    });

    this.redis = new Redis(config.REDIS_URL);
    this.initializePlatformRules();
  }

  private initializePlatformRules(): void {
    // Platform-specific rules
    this.platformRules.set('vestiaire', {
      canScrape: true,
      rateLimit: 30,
      userAgent: config.SCRAPER_USER_AGENT,
      requiresAuth: false,
      apiAvailable: false,
    });

    this.platformRules.set('therealreal', {
      canScrape: true,
      rateLimit: 20,
      userAgent: config.SCRAPER_USER_AGENT,
      requiresAuth: false,
      apiAvailable: false,
    });

    this.platformRules.set('stockx', {
      canScrape: false,
      rateLimit: 60,
      apiAvailable: true,
      apiEndpoint: 'https://api.stockx.com',
    });

    this.platformRules.set('ebay', {
      canScrape: false,
      rateLimit: 100,
      apiAvailable: true,
      apiEndpoint: 'https://api.ebay.com',
    });

    this.platformRules.set('fashionphile', {
      canScrape: true,
      rateLimit: 25,
      userAgent: config.SCRAPER_USER_AGENT,
      requiresAuth: false,
      apiAvailable: false,
    });

    this.platformRules.set('rebag', {
      canScrape: true,
      rateLimit: 25,
      userAgent: config.SCRAPER_USER_AGENT,
      requiresAuth: false,
      apiAvailable: false,
    });
  }

  async process(job: Job): Promise<void> {
    const scraperJob = job.data as ScraperJob;
    
    // Check compliance
    const rules = await this.checkCompliance(scraperJob.platform);
    if (!rules.canScrape && !rules.apiAvailable) {
      throw new Error(`Scraping not allowed for ${scraperJob.platform}`);
    }

    // Enforce rate limiting
    await this.enforceRateLimit(scraperJob.platform, rules.rateLimit);

    // Choose scraping method
    if (rules.apiAvailable) {
      await this.scrapeViaAPI(scraperJob, rules);
    } else {
      await this.scrapeViaWeb(scraperJob, rules);
    }

    // Log scraping activity
    await this.logScrapingActivity(scraperJob.platform, 'success');
  }

  private async checkCompliance(platform: string): Promise<PlatformRules> {
    const rules = this.platformRules.get(platform);
    
    if (!rules) {
      throw new Error(`Unknown platform: ${platform}`);
    }

    // Check robots.txt if configured
    if (config.RESPECT_ROBOTS_TXT) {
      const robotsAllowed = await this.checkRobotsTxt(platform);
      if (!robotsAllowed) {
        rules.canScrape = false;
      }
    }

    return rules;
  }

  private async checkRobotsTxt(platform: string): Promise<boolean> {
    try {
      // Simplified robots.txt check
      // In production, use a proper robots.txt parser
      const response = await axios.get(`https://${platform}.com/robots.txt`);
      const content = response.data.toLowerCase();
      
      if (content.includes('user-agent: *') && content.includes('disallow: /')) {
        return false;
      }
      
      return true;
    } catch (error) {
      this.log('warn', `Failed to check robots.txt for ${platform}`, error);
      return true; // Allow if can't check
    }
  }

  private async enforceRateLimit(platform: string, limit: number): Promise<void> {
    const key = `rate-limit:${platform}`;
    const current = await this.redis.incr(key);
    
    if (current === 1) {
      await this.redis.expire(key, 60); // 1 minute window
    }
    
    if (current > limit) {
      const ttl = await this.redis.ttl(key);
      throw new Error(`Rate limit exceeded for ${platform}. Wait ${ttl} seconds.`);
    }

    // Add delay between requests
    await new Promise(resolve => setTimeout(resolve, config.SCRAPER_DELAY_MS));
  }

  private async scrapeViaAPI(job: ScraperJob, rules: PlatformRules): Promise<void> {
    const scraper = this.getAPIScraper(job.platform);
    const results = await scraper.search(job);
    
    await this.processResults(job.platform, results);
  }

  private async scrapeViaWeb(job: ScraperJob, rules: PlatformRules): Promise<void> {
    const scraper = this.getWebScraper(job.platform);
    const results = await scraper.search(job, rules);
    
    await this.processResults(job.platform, results);
  }

  private getAPIScraper(platform: string): any {
    // Platform-specific API scrapers
    switch (platform) {
      case 'stockx':
        return new StockXAPIScraper();
      case 'ebay':
        return new EbayAPIScraper();
      default:
        throw new Error(`No API scraper for ${platform}`);
    }
  }

  private getWebScraper(platform: string): any {
    // Platform-specific web scrapers
    switch (platform) {
      case 'vestiaire':
        return new VestiaireScraper();
      case 'therealreal':
        return new TheRealRealScraper();
      case 'fashionphile':
        return new FashionphileScraper();
      case 'rebag':
        return new RebagScraper();
      default:
        throw new Error(`No web scraper for ${platform}`);
    }
  }

  private async processResults(platform: string, results: any[]): Promise<void> {
    if (!results || results.length === 0) {
      this.log('info', `No results from ${platform}`);
      return;
    }

    // Transform and validate results
    const listings = results.map(result => this.transformListing(platform, result));
    
    // Queue for indexing
    for (const listing of listings) {
      await queueManager.publish('search.index', {
        action: 'index',
        index: 'listings',
        id: listing.id,
        document: listing,
      });
    }

    this.log('info', `Processed ${listings.length} listings from ${platform}`);
  }

  private transformListing(platform: string, rawData: any): any {
    // Transform platform-specific data to common format
    return {
      id: `${platform}_${rawData.id || rawData.listing_id}`,
      title: rawData.title || rawData.name,
      description: rawData.description,
      brand: rawData.brand,
      category: rawData.category,
      price: {
        amount: parseFloat(rawData.price || rawData.current_price),
        currency: rawData.currency || 'USD',
        original: parseFloat(rawData.original_price || rawData.retail_price),
      },
      condition: rawData.condition,
      size: rawData.size,
      color: rawData.color,
      images: rawData.images || [],
      seller: {
        id: rawData.seller_id,
        name: rawData.seller_name,
        rating: rawData.seller_rating,
      },
      platform: {
        name: platform,
        listing_id: rawData.id || rawData.listing_id,
        url: rawData.url,
      },
      scraped_at: new Date(),
    };
  }

  private async logScrapingActivity(
    platform: string,
    status: string,
    details?: any
  ): Promise<void> {
    await this.redis.lpush(
      `scraping-log:${platform}`,
      JSON.stringify({
        timestamp: new Date(),
        status,
        details,
      })
    );
    
    // Keep only last 1000 logs
    await this.redis.ltrim(`scraping-log:${platform}`, 0, 999);
  }
}

// Simplified scraper implementations
class StockXAPIScraper {
  async search(job: ScraperJob): Promise<any[]> {
    // Implementation would use StockX API
    logger.info('StockX API search', job);
    return [];
  }
}

class EbayAPIScraper {
  async search(job: ScraperJob): Promise<any[]> {
    // Implementation would use eBay API
    logger.info('eBay API search', job);
    return [];
  }
}

class VestiaireScraper {
  async search(job: ScraperJob, rules: PlatformRules): Promise<any[]> {
    // Implementation would scrape Vestiaire Collective
    logger.info('Vestiaire web scrape', job);
    return [];
  }
}

class TheRealRealScraper {
  async search(job: ScraperJob, rules: PlatformRules): Promise<any[]> {
    // Implementation would scrape The RealReal
    logger.info('TheRealReal web scrape', job);
    return [];
  }
}

class FashionphileScraper {
  async search(job: ScraperJob, rules: PlatformRules): Promise<any[]> {
    // Implementation would scrape Fashionphile
    logger.info('Fashionphile web scrape', job);
    return [];
  }
}

class RebagScraper {
  async search(job: ScraperJob, rules: PlatformRules): Promise<any[]> {
    // Implementation would scrape Rebag
    logger.info('Rebag web scrape', job);
    return [];
  }
}