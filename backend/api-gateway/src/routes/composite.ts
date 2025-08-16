import { Router, Request, Response, NextFunction } from 'express';
import { responseAggregator } from '../services/responseAggregator';
import { authMiddleware } from '../middleware/auth';
import { cacheMiddleware } from '../middleware/cacheMiddleware';
import { RouteValidator } from '../middleware/routeValidator';
import { logger } from '../utils/logger';

interface AuthRequest extends Request {
  user?: any;
  correlationId?: string;
}

export const compositeRouter = Router();

/**
 * Enhanced listing details with user context
 */
compositeRouter.get(
  '/listings/:id/details',
  RouteValidator.validate('/api/composite/listings/:id/details'),
  cacheMiddleware.cache({ ttl: 300, keyPrefix: 'listing-details' }),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const listingId = req.params.id;
      const userId = req.user?.id;
      
      const details = await responseAggregator.getListingDetails(
        listingId,
        userId,
        req.correlationId
      );
      
      res.json(details);
    } catch (error) {
      logger.error('Failed to get listing details:', error);
      next(error);
    }
  }
);

/**
 * User dashboard with aggregated data
 */
compositeRouter.get(
  '/user/dashboard',
  authMiddleware,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user.id;
      
      const dashboard = await responseAggregator.getUserDashboard(
        userId,
        req.correlationId
      );
      
      res.json(dashboard);
    } catch (error) {
      logger.error('Failed to get user dashboard:', error);
      next(error);
    }
  }
);

/**
 * Enhanced search with recommendations
 */
compositeRouter.post(
  '/search/enhanced',
  RouteValidator.validate('/api/composite/search/enhanced'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const searchQuery = req.body;
      const userId = req.user?.id;
      
      const results = await responseAggregator.enhancedSearch(
        searchQuery,
        userId,
        req.correlationId
      );
      
      res.json(results);
    } catch (error) {
      logger.error('Enhanced search failed:', error);
      next(error);
    }
  }
);

/**
 * Process checkout with multiple services
 */
compositeRouter.post(
  '/checkout/process',
  authMiddleware,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const checkoutData = req.body;
      const userId = req.user.id;
      
      const result = await responseAggregator.processCheckout(
        checkoutData,
        userId,
        req.correlationId
      );
      
      res.json(result);
    } catch (error) {
      logger.error('Checkout processing failed:', error);
      next(error);
    }
  }
);

/**
 * Get personalized homepage data
 */
compositeRouter.get(
  '/homepage',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.id;
      
      const requests = [
        {
          service: 'search',
          endpoint: '/api/v1/listings/trending',
        },
        {
          service: 'search',
          endpoint: '/api/v1/listings/new-arrivals',
        },
        {
          service: 'search',
          endpoint: '/api/v1/brands/featured',
        },
      ];
      
      if (userId) {
        requests.push({
          service: 'search',
          endpoint: `/api/v1/listings/recommended/${userId}`,
        });
        
        requests.push({
          service: 'auth',
          endpoint: `/api/v1/users/${userId}/recently-viewed`,
        });
      }
      
      const results = await responseAggregator.aggregate(
        requests,
        req.correlationId || ''
      );
      
      res.json({
        trending: results.search?.data || [],
        newArrivals: results.search?.data || [],
        featuredBrands: results.search?.data || [],
        recommended: userId ? results.search?.data || [] : [],
        recentlyViewed: userId ? results.auth?.data || [] : [],
      });
    } catch (error) {
      logger.error('Failed to get homepage data:', error);
      next(error);
    }
  }
);

/**
 * Batch operations endpoint
 */
compositeRouter.post(
  '/batch',
  authMiddleware,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { operations } = req.body;
      
      if (!Array.isArray(operations)) {
        return res.status(400).json({ error: 'Operations must be an array' });
      }
      
      if (operations.length > 10) {
        return res.status(400).json({ error: 'Maximum 10 operations allowed' });
      }
      
      const requests = operations.map(op => ({
        service: op.service,
        endpoint: op.endpoint,
        method: op.method || 'GET',
        data: op.data,
        headers: {
          ...op.headers,
          'x-user-id': req.user.id,
        },
      }));
      
      const results = await responseAggregator.aggregate(
        requests,
        req.correlationId || ''
      );
      
      res.json(results);
    } catch (error) {
      logger.error('Batch operation failed:', error);
      next(error);
    }
  }
);