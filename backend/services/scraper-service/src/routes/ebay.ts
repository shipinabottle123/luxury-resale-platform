import { Router, Request, Response, NextFunction } from 'express';
import { getEbayClient, SearchParams } from '../integrations/ebay';
import { SyncManager } from '../integrations/syncManager';
import { logger } from '../utils/logger';
import { z } from 'zod';

const router = Router();
const syncManager = SyncManager.getInstance();

// Validation schemas
const searchSchema = z.object({
  query: z.string().min(1).max(200),
  category: z.string().optional(),
  minPrice: z.number().min(0).optional(),
  maxPrice: z.number().min(0).optional(),
  condition: z.array(z.string()).optional(),
  brand: z.array(z.string()).optional(),
  size: z.array(z.string()).optional(),
  color: z.array(z.string()).optional(),
  sortBy: z.enum(['price_asc', 'price_desc', 'ending_soonest', 'newly_listed']).optional(),
  limit: z.number().min(1).max(100).default(50),
  offset: z.number().min(0).default(0)
});

const syncConfigSchema = z.object({
  enabled: z.boolean().optional(),
  schedule: z.string().optional(),
  searchQueries: z.array(z.object({
    query: z.string(),
    category: z.string().optional(),
    brands: z.array(z.string()).optional(),
    minPrice: z.number().optional(),
    maxPrice: z.number().optional()
  })).optional(),
  batchSize: z.number().min(1).max(100).optional(),
  rateLimit: z.object({
    requestsPerSecond: z.number().min(1).max(10),
    burstLimit: z.number().min(1).max(20)
  }).optional()
});

/**
 * Search eBay products
 * GET /api/scraper/ebay/search
 */
router.get('/search', async (req: Request, res: Response, next: NextFunction) => {
  try {
    // Validate query parameters
    const params = searchSchema.parse({
      ...req.query,
      minPrice: req.query.minPrice ? Number(req.query.minPrice) : undefined,
      maxPrice: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : 50,
      offset: req.query.offset ? Number(req.query.offset) : 0,
      condition: req.query.condition ? String(req.query.condition).split(',') : undefined,
      brand: req.query.brand ? String(req.query.brand).split(',') : undefined,
      size: req.query.size ? String(req.query.size).split(',') : undefined,
      color: req.query.color ? String(req.query.color).split(',') : undefined
    });

    const ebayClient = getEbayClient();
    const products = await ebayClient.search(params as SearchParams);

    res.json({
      success: true,
      data: {
        products,
        count: products.length,
        query: params.query,
        offset: params.offset,
        limit: params.limit
      }
    });
  } catch (error: any) {
    if (error.name === 'ZodError') {
      return res.status(400).json({
        success: false,
        error: 'Invalid search parameters',
        details: error.errors
      });
    }
    
    logger.error('eBay search failed:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to search eBay products',
      message: error.message
    });
  }
});

/**
 * Get eBay product details
 * GET /api/scraper/ebay/product/:itemId
 */
router.get('/product/:itemId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { itemId } = req.params;
    
    if (!itemId) {
      return res.status(400).json({
        success: false,
        error: 'Item ID is required'
      });
    }

    const ebayClient = getEbayClient();
    const product = await ebayClient.getProduct(itemId);

    res.json({
      success: true,
      data: product
    });
  } catch (error: any) {
    logger.error(`Failed to get eBay product ${req.params.itemId}:`, error);
    res.status(500).json({
      success: false,
      error: 'Failed to get product details',
      message: error.message
    });
  }
});

/**
 * Get eBay categories
 * GET /api/scraper/ebay/categories
 */
router.get('/categories', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parentId = req.query.parentId as string | undefined;
    
    const ebayClient = getEbayClient();
    const categories = await ebayClient.getCategories(parentId);

    res.json({
      success: true,
      data: categories
    });
  } catch (error: any) {
    logger.error('Failed to get eBay categories:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get categories',
      message: error.message
    });
  }
});

/**
 * Start eBay sync
 * POST /api/scraper/ebay/sync/start
 */
router.post('/sync/start', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await syncManager.startSync('ebay');
    
    res.json({
      success: true,
      message: 'eBay sync started successfully'
    });
  } catch (error: any) {
    logger.error('Failed to start eBay sync:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to start sync',
      message: error.message
    });
  }
});

/**
 * Stop eBay sync
 * POST /api/scraper/ebay/sync/stop
 */
router.post('/sync/stop', async (req: Request, res: Response, next: NextFunction) => {
  try {
    syncManager.stopSync('ebay');
    
    res.json({
      success: true,
      message: 'eBay sync stopped successfully'
    });
  } catch (error: any) {
    logger.error('Failed to stop eBay sync:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to stop sync',
      message: error.message
    });
  }
});

/**
 * Get sync status
 * GET /api/scraper/ebay/sync/status
 */
router.get('/sync/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status = syncManager.getSyncStatus();
    const ebayStatus = status.find(s => s.platform === 'ebay');
    
    if (!ebayStatus) {
      return res.status(404).json({
        success: false,
        error: 'eBay sync status not found'
      });
    }
    
    res.json({
      success: true,
      data: ebayStatus
    });
  } catch (error: any) {
    logger.error('Failed to get sync status:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get sync status',
      message: error.message
    });
  }
});

/**
 * Force immediate sync
 * POST /api/scraper/ebay/sync/force
 */
router.post('/sync/force', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await syncManager.forceSync('ebay');
    
    res.json({
      success: true,
      message: 'eBay sync completed',
      data: result
    });
  } catch (error: any) {
    logger.error('Failed to force eBay sync:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to force sync',
      message: error.message
    });
  }
});

/**
 * Update sync configuration
 * PUT /api/scraper/ebay/sync/config
 */
router.put('/sync/config', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const config = syncConfigSchema.parse(req.body);
    syncManager.updateConfig('ebay', config as any);
    
    res.json({
      success: true,
      message: 'eBay sync configuration updated successfully'
    });
  } catch (error: any) {
    if (error.name === 'ZodError') {
      return res.status(400).json({
        success: false,
        error: 'Invalid configuration',
        details: error.errors
      });
    }
    
    logger.error('Failed to update eBay sync config:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update configuration',
      message: error.message
    });
  }
});

/**
 * Test eBay credentials
 * GET /api/scraper/ebay/test
 */
router.get('/test', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ebayClient = getEbayClient();
    const isValid = await ebayClient.validateCredentials();
    
    if (isValid) {
      res.json({
        success: true,
        message: 'eBay API credentials are valid'
      });
    } else {
      res.status(401).json({
        success: false,
        error: 'Invalid eBay API credentials'
      });
    }
  } catch (error: any) {
    logger.error('Failed to test eBay credentials:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to validate credentials',
      message: error.message
    });
  }
});

/**
 * Health check
 * GET /api/scraper/ebay/health
 */
router.get('/health', async (req: Request, res: Response) => {
  try {
    const ebayClient = getEbayClient();
    const isHealthy = await ebayClient.validateCredentials();
    
    res.json({
      success: true,
      status: isHealthy ? 'healthy' : 'unhealthy',
      timestamp: new Date().toISOString()
    });
  } catch (error: any) {
    res.status(503).json({
      success: false,
      status: 'unhealthy',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

export default router;