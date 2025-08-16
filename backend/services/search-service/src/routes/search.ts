import { Router } from 'express';
import { elasticClient } from '../index';
import { buildSearchQuery } from '../utils/queryBuilder';
import { logger } from '../utils/logger';
import { cacheMiddleware } from '../middleware/cache';

export const searchRouter = Router();

// Main search endpoint
searchRouter.get('/', cacheMiddleware(300), async (req, res, next) => {
  try {
    const {
      q: query,
      brand,
      category,
      minPrice,
      maxPrice,
      condition,
      size,
      color,
      platform,
      sort = 'relevance',
      page = 1,
      limit = 20,
    } = req.query;
    
    const from = (Number(page) - 1) * Number(limit);
    
    // Build Elasticsearch query
    const searchQuery = buildSearchQuery({
      query: query as string,
      filters: {
        brand: brand as string,
        category: category as string,
        minPrice: Number(minPrice) || undefined,
        maxPrice: Number(maxPrice) || undefined,
        condition: condition as string,
        size: size as string,
        color: color as string,
        platform: platform as string,
      },
      sort: sort as string,
    });
    
    // Execute search
    const searchResult = await elasticClient.search({
      index: 'listings',
      from,
      size: Number(limit),
      body: searchQuery,
    });
    
    // Extract results
    const hits = searchResult.hits.hits.map((hit: any) => ({
      id: hit._id,
      score: hit._score,
      ...hit._source,
    }));
    
    // Get aggregations for filters
    const aggregations = searchResult.aggregations || {};
    
    res.json({
      results: hits,
      total: searchResult.hits.total,
      page: Number(page),
      limit: Number(limit),
      facets: aggregations,
    });
  } catch (error) {
    logger.error('Search error:', error);
    next(error);
  }
});

// Autocomplete/suggestions endpoint
searchRouter.get('/suggest', cacheMiddleware(600), async (req, res, next) => {
  try {
    const { q: query } = req.query;
    
    if (!query || (query as string).length < 2) {
      return res.json({ suggestions: [] });
    }
    
    const result = await elasticClient.search({
      index: 'listings',
      body: {
        suggest: {
          text: query as string,
          title_suggest: {
            phrase: {
              field: 'title.suggest',
              size: 5,
              gram_size: 3,
              confidence: 0.5,
              max_errors: 2,
            },
          },
          brand_suggest: {
            term: {
              field: 'brand',
              size: 3,
            },
          },
        },
      },
    });
    
    const suggestions = [];
    
    // Process suggestions
    if (result.suggest?.title_suggest) {
      const titleSuggestions = result.suggest.title_suggest[0];
      if (Array.isArray(titleSuggestions.options)) {
        suggestions.push(...titleSuggestions.options.map((opt: any) => opt.text));
      }
    }
    
    if (result.suggest?.brand_suggest) {
      const brandSuggestions = result.suggest.brand_suggest[0];
      if (Array.isArray(brandSuggestions.options)) {
        suggestions.push(...brandSuggestions.options.map((opt: any) => opt.text));
      }
    }
    
    res.json({
      suggestions: [...new Set(suggestions)].slice(0, 10),
    });
  } catch (error) {
    logger.error('Suggest error:', error);
    next(error);
  }
});

// Advanced search with visual similarity (placeholder for image search)
searchRouter.post('/visual', async (req, res, next) => {
  try {
    const { imageUrl, imageEmbedding } = req.body;
    
    if (!imageUrl && !imageEmbedding) {
      return res.status(400).json({ error: 'Image URL or embedding required' });
    }
    
    // TODO: Implement visual similarity search using vector embeddings
    // For MVP, return mock results
    res.json({
      message: 'Visual search endpoint - implementation pending',
      results: [],
    });
  } catch (error) {
    logger.error('Visual search error:', error);
    next(error);
  }
});