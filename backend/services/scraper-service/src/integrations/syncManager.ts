import { getEbayClient, InternalProduct } from './ebay';
import { getStockXClient } from './stockx';
import { logger } from '../utils/logger';
import { CronJob } from 'cron';
import EventEmitter from 'events';

export interface SyncConfig {
  platform: 'ebay' | 'stockx' | 'vestiaire';
  enabled: boolean;
  schedule: string; // Cron expression
  searchQueries: Array<{
    query: string;
    category?: string;
    brands?: string[];
    minPrice?: number;
    maxPrice?: number;
  }>;
  batchSize: number;
  rateLimit: {
    requestsPerSecond: number;
    burstLimit: number;
  };
}

export interface SyncResult {
  platform: string;
  startTime: Date;
  endTime: Date;
  totalProducts: number;
  newProducts: number;
  updatedProducts: number;
  failedProducts: number;
  errors: string[];
}

export interface ProductProcessor {
  (products: InternalProduct[]): Promise<void>;
}

/**
 * Manages data synchronization from various platforms
 */
export class SyncManager extends EventEmitter {
  private static instance: SyncManager;
  private jobs: Map<string, CronJob> = new Map();
  private syncConfigs: Map<string, SyncConfig> = new Map();
  private productProcessor?: ProductProcessor;
  private isRunning: Map<string, boolean> = new Map();
  private lastSyncResults: Map<string, SyncResult> = new Map();

  private constructor() {
    super();
    this.loadConfigurations();
  }

  static getInstance(): SyncManager {
    if (!SyncManager.instance) {
      SyncManager.instance = new SyncManager();
    }
    return SyncManager.instance;
  }

  /**
   * Load sync configurations
   */
  private loadConfigurations(): void {
    // Default eBay configuration
    const ebayConfig: SyncConfig = {
      platform: 'ebay',
      enabled: true,
      schedule: process.env.EBAY_SYNC_SCHEDULE || '0 */6 * * *', // Every 6 hours
      searchQueries: [
        {
          query: 'luxury handbag',
          category: '169291', // Women's Bags & Handbags
          brands: ['Chanel', 'Louis Vuitton', 'Hermès', 'Gucci', 'Prada', 'Dior'],
          minPrice: 100,
          maxPrice: 50000
        },
        {
          query: 'designer shoes',
          category: '3034', // Women's Shoes
          brands: ['Christian Louboutin', 'Jimmy Choo', 'Manolo Blahnik', 'Balenciaga'],
          minPrice: 50,
          maxPrice: 5000
        },
        {
          query: 'luxury watch',
          category: '31387', // Wristwatches
          brands: ['Rolex', 'Omega', 'Cartier', 'Patek Philippe', 'Audemars Piguet'],
          minPrice: 500,
          maxPrice: 100000
        }
      ],
      batchSize: 50,
      rateLimit: {
        requestsPerSecond: 5,
        burstLimit: 10
      }
    };

    this.syncConfigs.set('ebay', ebayConfig);

    // StockX configuration (simpler for MVP)
    const stockxConfig: SyncConfig = {
      platform: 'stockx',
      enabled: true,
      schedule: process.env.STOCKX_SYNC_SCHEDULE || '0 */12 * * *', // Every 12 hours
      searchQueries: [
        { query: 'Jordan 1' },
        { query: 'Yeezy' },
        { query: 'Supreme' },
        { query: 'Rolex' }
      ],
      batchSize: 20,
      rateLimit: {
        requestsPerSecond: 2,
        burstLimit: 5
      }
    };

    this.syncConfigs.set('stockx', stockxConfig);
  }

  /**
   * Set product processor callback
   */
  setProductProcessor(processor: ProductProcessor): void {
    this.productProcessor = processor;
  }

  /**
   * Start all enabled sync jobs
   */
  async startAll(): Promise<void> {
    for (const [platform, config] of this.syncConfigs) {
      if (config.enabled) {
        await this.startSync(platform);
      }
    }
    logger.info('All sync jobs started');
  }

  /**
   * Start sync for a specific platform
   */
  async startSync(platform: string): Promise<void> {
    const config = this.syncConfigs.get(platform);
    if (!config) {
      throw new Error(`No configuration found for platform: ${platform}`);
    }

    if (!config.enabled) {
      logger.warn(`Sync for ${platform} is disabled`);
      return;
    }

    // Stop existing job if any
    this.stopSync(platform);

    // Create new cron job
    const job = new CronJob(
      config.schedule,
      async () => {
        await this.executeSyncJob(platform);
      },
      null,
      true,
      'America/New_York'
    );

    this.jobs.set(platform, job);
    logger.info(`Sync job started for ${platform} with schedule: ${config.schedule}`);

    // Execute initial sync
    await this.executeSyncJob(platform);
  }

  /**
   * Stop sync for a specific platform
   */
  stopSync(platform: string): void {
    const job = this.jobs.get(platform);
    if (job) {
      job.stop();
      this.jobs.delete(platform);
      logger.info(`Sync job stopped for ${platform}`);
    }
  }

  /**
   * Stop all sync jobs
   */
  stopAll(): void {
    for (const [platform, job] of this.jobs) {
      job.stop();
      logger.info(`Stopping sync job for ${platform}`);
    }
    this.jobs.clear();
  }

  /**
   * Execute sync job for a platform
   */
  private async executeSyncJob(platform: string): Promise<SyncResult> {
    // Check if already running
    if (this.isRunning.get(platform)) {
      logger.warn(`Sync job for ${platform} is already running, skipping`);
      return this.lastSyncResults.get(platform)!;
    }

    this.isRunning.set(platform, true);
    const startTime = new Date();
    const result: SyncResult = {
      platform,
      startTime,
      endTime: new Date(),
      totalProducts: 0,
      newProducts: 0,
      updatedProducts: 0,
      failedProducts: 0,
      errors: []
    };

    try {
      this.emit('sync:start', { platform, startTime });
      logger.info(`Starting sync for ${platform}`);

      const config = this.syncConfigs.get(platform)!;

      switch (platform) {
        case 'ebay':
          await this.syncEbay(config, result);
          break;
        case 'stockx':
          await this.syncStockX(config, result);
          break;
        case 'vestiaire':
          // TODO: Implement Vestiaire sync
          logger.warn('Vestiaire sync not yet implemented');
          break;
        default:
          throw new Error(`Unknown platform: ${platform}`);
      }

      result.endTime = new Date();
      this.lastSyncResults.set(platform, result);
      this.emit('sync:complete', result);
      
      logger.info(`Sync completed for ${platform}:`, {
        duration: result.endTime.getTime() - result.startTime.getTime(),
        totalProducts: result.totalProducts,
        newProducts: result.newProducts,
        updatedProducts: result.updatedProducts,
        failedProducts: result.failedProducts
      });

    } catch (error: any) {
      logger.error(`Sync failed for ${platform}:`, error);
      result.errors.push(error.message);
      result.endTime = new Date();
      this.emit('sync:error', { platform, error: error.message });
    } finally {
      this.isRunning.set(platform, false);
    }

    return result;
  }

  /**
   * Sync eBay products
   */
  private async syncEbay(config: SyncConfig, result: SyncResult): Promise<void> {
    const ebayClient = getEbayClient();
    const allProducts: InternalProduct[] = [];

    // Process each search query
    for (const searchQuery of config.searchQueries) {
      try {
        logger.info(`Syncing eBay query: ${searchQuery.query}`);
        
        const syncResult = await ebayClient.syncProducts(searchQuery.query, {
          category: searchQuery.category,
          brand: searchQuery.brands,
          minPrice: searchQuery.minPrice,
          maxPrice: searchQuery.maxPrice,
          limit: config.batchSize
        });

        result.totalProducts += syncResult.total;
        allProducts.push(...syncResult.products);

        // Rate limiting
        await this.rateLimit(config.rateLimit);

      } catch (error: any) {
        logger.error(`Failed to sync eBay query "${searchQuery.query}":`, error);
        result.errors.push(`Query "${searchQuery.query}": ${error.message}`);
        result.failedProducts += config.batchSize;
      }
    }

    // Process products in batches
    if (this.productProcessor && allProducts.length > 0) {
      await this.processBatches(allProducts, config.batchSize);
    }

    // TODO: Track new vs updated products
    result.newProducts = allProducts.length; // For now, assume all are new
  }

  /**
   * Sync StockX products
   */
  private async syncStockX(config: SyncConfig, result: SyncResult): Promise<void> {
    const stockxClient = getStockXClient();
    const allProducts: InternalProduct[] = [];

    // Process each search query
    for (const searchQuery of config.searchQueries) {
      try {
        logger.info(`Syncing StockX query: ${searchQuery.query}`);
        
        const products = await stockxClient.search({
          query: searchQuery.query,
          limit: config.batchSize
        });

        result.totalProducts += products.length;
        allProducts.push(...products);

        // Rate limiting
        await this.rateLimit(config.rateLimit);

      } catch (error: any) {
        logger.error(`Failed to sync StockX query "${searchQuery.query}":`, error);
        result.errors.push(`Query "${searchQuery.query}": ${error.message}`);
        result.failedProducts += config.batchSize;
      }
    }

    // Process products in batches
    if (this.productProcessor && allProducts.length > 0) {
      await this.processBatches(allProducts, config.batchSize);
    }

    // TODO: Track new vs updated products
    result.newProducts = allProducts.length; // For now, assume all are new
  }

  /**
   * Process products in batches
   */
  private async processBatches(products: InternalProduct[], batchSize: number): Promise<void> {
    if (!this.productProcessor) return;

    for (let i = 0; i < products.length; i += batchSize) {
      const batch = products.slice(i, i + batchSize);
      try {
        await this.productProcessor(batch);
        logger.info(`Processed batch of ${batch.length} products`);
      } catch (error: any) {
        logger.error(`Failed to process batch:`, error);
      }
    }
  }

  /**
   * Apply rate limiting
   */
  private async rateLimit(limits: SyncConfig['rateLimit']): Promise<void> {
    const delay = 1000 / limits.requestsPerSecond;
    await new Promise(resolve => setTimeout(resolve, delay));
  }

  /**
   * Get sync status for all platforms
   */
  getSyncStatus(): Array<{
    platform: string;
    enabled: boolean;
    running: boolean;
    lastSync?: SyncResult;
    nextRun?: Date;
  }> {
    const status = [];

    for (const [platform, config] of this.syncConfigs) {
      const job = this.jobs.get(platform);
      const item = {
        platform,
        enabled: config.enabled,
        running: this.isRunning.get(platform) || false,
        lastSync: this.lastSyncResults.get(platform),
        nextRun: job ? job.nextDates(1)[0]?.toJSDate() : undefined
      };
      status.push(item);
    }

    return status;
  }

  /**
   * Update sync configuration
   */
  updateConfig(platform: string, config: Partial<SyncConfig>): void {
    const existing = this.syncConfigs.get(platform);
    if (!existing) {
      throw new Error(`No configuration found for platform: ${platform}`);
    }

    const updated = { ...existing, ...config };
    this.syncConfigs.set(platform, updated);

    // Restart job if enabled
    if (updated.enabled && this.jobs.has(platform)) {
      this.stopSync(platform);
      this.startSync(platform);
    }

    logger.info(`Configuration updated for ${platform}`);
  }

  /**
   * Force immediate sync for a platform
   */
  async forceSync(platform: string): Promise<SyncResult> {
    logger.info(`Force sync triggered for ${platform}`);
    return await this.executeSyncJob(platform);
  }
}