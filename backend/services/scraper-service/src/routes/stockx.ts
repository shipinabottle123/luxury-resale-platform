import { Router, Request, Response, NextFunction } from 'express';
import { getStockXClient } from '../integrations/stockx';
import { logger } from '../utils/logger';
import { z } from 'zod';

const router = Router();

// Validation schema
const searchSchema = z.object({
  query: z.string().min(1).max(200),
  limit: z.number().min(1).max(50).default(20),
  page: z.number().min(1).default(1)
});

/**
 * Search StockX products
 * GET /api/scraper/stockx/search
 */
router.get('/search', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const params = searchSchema.parse({
      query: req.query.query,
      limit: req.query.limit ? Number(req.query.limit) : 20,
      page: req.query.page ? Number(req.query.page) : 1
    });

    const stockxClient = getStockXClient();
    const products = await stockxClient.search(params);

    res.json({
      success: true,
      data: {
        products,
        count: products.length,
        query: params.query,
        page: params.page,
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
    
    logger.error('StockX search failed:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to search StockX products',
      message: error.message
    });
  }
});

/**
 * Sync popular StockX products
 * POST /api/scraper/stockx/sync
 */
router.post('/sync', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const stockxClient = getStockXClient();
    const products = await stockxClient.syncPopularProducts();
    
    res.json({
      success: true,
      message: 'StockX sync completed',
      data: {
        totalProducts: products.length,
        products: products.slice(0, 10) // Return first 10 as sample
      }
    });
  } catch (error: any) {
    logger.error('StockX sync failed:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to sync StockX products',
      message: error.message
    });
  }
});

/**
 * Health check
 * GET /api/scraper/stockx/health
 */
router.get('/health', async (req: Request, res: Response) => {
  res.json({
    success: true,
    status: 'healthy',
    service: 'stockx-integration',
    timestamp: new Date().toISOString()
  });
});

export default router;