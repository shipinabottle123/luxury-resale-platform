import { Router } from 'express';
import { elasticClient, listingsCollection } from '../index';
import { buildSimilarItemsQuery } from '../utils/queryBuilder';
import { logger } from '../utils/logger';
import { cacheMiddleware } from '../middleware/cache';
import { AppError } from '../middleware/errorHandler';

export const listingsRouter = Router();

// Get listing by ID
listingsRouter.get('/:id', cacheMiddleware(600), async (req, res, next) => {
  try {
    const { id } = req.params;
    
    // Try to get from Elasticsearch first
    try {
      const esResult = await elasticClient.get({
        index: 'listings',
        id,
      });
      
      // Increment view count
      await elasticClient.update({
        index: 'listings',
        id,
        body: {
          script: {
            source: 'ctx._source.viewCount = (ctx._source.viewCount == null) ? 1 : ctx._source.viewCount + 1',
          },
        },
      }).catch(err => logger.error('Failed to update view count:', err));
      
      res.json({
        listing: {
          id: esResult._id,
          ...(esResult._source as any),
        },
      });
    } catch (esError) {
      // Fallback to MongoDB if not in Elasticsearch
      const listing = await listingsCollection.findOne({ id });
      
      if (!listing) {
        throw new AppError('Listing not found', 404);
      }
      
      // Update view count in MongoDB
      await listingsCollection.updateOne(
        { id },
        { $inc: { viewCount: 1 } }
      );
      
      res.json({ listing });
    }
  } catch (error) {
    next(error);
  }
});

// Get similar listings
listingsRouter.get('/:id/similar', cacheMiddleware(600), async (req, res, next) => {
  try {
    const { id } = req.params;
    const { limit = 12 } = req.query;
    
    // Get the original listing first
    let originalListing;
    
    try {
      const esResult = await elasticClient.get({
        index: 'listings',
        id,
      });
      originalListing = esResult._source;
    } catch (esError) {
      // Fallback to MongoDB
      originalListing = await listingsCollection.findOne({ id });
      
      if (!originalListing) {
        throw new AppError('Listing not found', 404);
      }
    }
    
    // Build and execute similar items query
    const similarQuery = buildSimilarItemsQuery(originalListing, Number(limit));
    
    const searchResult = await elasticClient.search({
      index: 'listings',
      body: similarQuery,
    });
    
    const similarListings = searchResult.hits.hits.map((hit: any) => ({
      id: hit._id,
      score: hit._score,
      ...hit._source,
    }));
    
    res.json({
      originalListing: {
        id,
        title: (originalListing as any).title,
        brand: (originalListing as any).brand,
        category: (originalListing as any).category,
      },
      similarListings,
      total: searchResult.hits.total,
    });
  } catch (error) {
    next(error);
  }
});

// Get price history for a listing
listingsRouter.get('/:id/price-history', cacheMiddleware(300), async (req, res, next) => {
  try {
    const { id } = req.params;
    const { days = 30 } = req.query;
    
    const dateFrom = new Date();
    dateFrom.setDate(dateFrom.getDate() - Number(days));
    
    const priceHistory = await elasticClient.search({
      index: 'price_history',
      body: {
        query: {
          bool: {
            filter: [
              { term: { listingId: id } },
              { range: { timestamp: { gte: dateFrom.toISOString() } } },
            ],
          },
        },
        sort: [{ timestamp: 'asc' }],
        size: 1000,
      },
    });
    
    const history = priceHistory.hits.hits.map((hit: any) => hit._source);
    
    // Calculate price statistics
    const prices = history.map((h: any) => h.price);
    const stats = {
      current: prices[prices.length - 1] || 0,
      highest: Math.max(...prices),
      lowest: Math.min(...prices),
      average: prices.reduce((a, b) => a + b, 0) / prices.length || 0,
      changeCount: history.filter((h: any) => h.changeAmount !== 0).length,
    };
    
    res.json({
      listingId: id,
      history,
      stats,
      period: `${days} days`,
    });
  } catch (error) {
    next(error);
  }
});

// Get trending listings
listingsRouter.get('/trending', cacheMiddleware(300), async (req, res, next) => {
  try {
    const { category, limit = 20 } = req.query;
    
    const must: any[] = [];
    const filter: any[] = [
      { term: { isSold: false } },
      { range: { createdAt: { gte: 'now-7d' } } }, // Last 7 days
    ];
    
    if (category) {
      filter.push({ term: { category: category as string } });
    }
    
    const trendingResult = await elasticClient.search({
      index: 'listings',
      body: {
        query: {
          bool: {
            must,
            filter,
          },
        },
        sort: [
          { viewCount: 'desc' },
          { favoriteCount: 'desc' },
          { dealScore: 'desc' },
        ],
        size: Number(limit),
      },
    });
    
    const listings = trendingResult.hits.hits.map((hit: any) => ({
      id: hit._id,
      ...hit._source,
    }));
    
    res.json({
      listings,
      total: trendingResult.hits.total,
    });
  } catch (error) {
    next(error);
  }
});

// Get deals (high deal score items)
listingsRouter.get('/deals', cacheMiddleware(300), async (req, res, next) => {
  try {
    const { 
      minScore = 70,
      category,
      brand,
      limit = 20,
      page = 1 
    } = req.query;
    
    const from = (Number(page) - 1) * Number(limit);
    const filter: any[] = [
      { term: { isSold: false } },
      { range: { dealScore: { gte: Number(minScore) } } },
    ];
    
    if (category) {
      filter.push({ term: { category: category as string } });
    }
    
    if (brand) {
      filter.push({ term: { brand: brand as string } });
    }
    
    const dealsResult = await elasticClient.search({
      index: 'listings',
      body: {
        query: {
          bool: {
            filter,
          },
        },
        sort: [
          { dealScore: 'desc' },
          { discountPercentage: 'desc' },
        ],
        from,
        size: Number(limit),
      },
    });
    
    const deals = dealsResult.hits.hits.map((hit: any) => ({
      id: hit._id,
      ...hit._source,
      savings: hit._source.originalPrice - hit._source.price,
    }));
    
    res.json({
      deals,
      total: dealsResult.hits.total,
      page: Number(page),
      limit: Number(limit),
    });
  } catch (error) {
    next(error);
  }
});