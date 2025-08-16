import { Client } from '@elastic/elasticsearch';
import { logger } from '../utils/logger';

export interface SearchQuery {
  text?: string;
  size?: number;
  from?: number;
  sort?: string;
  filters?: SearchFilters;
  facets?: string[];
  userId?: string;
  sessionId?: string;
  includeAggregations?: boolean;
}

export interface SearchFilters {
  brand?: string[];
  category?: string[];
  subcategory?: string[];
  priceRange?: {
    min?: number;
    max?: number;
  };
  condition?: string[];
  size?: string[];
  color?: string[];
  platform?: string[];
  authenticated?: boolean;
  seller?: string[];
  location?: {
    lat: number;
    lon: number;
    distance: string;
  };
  inStock?: boolean;
  freeShipping?: boolean;
  materials?: string[];
  gender?: string[];
  season?: string[];
}

export interface SearchResult {
  total: number;
  hits: any[];
  facets?: any;
  suggestions?: string[];
  spellCheck?: string;
  took: number;
  maxScore?: number;
}

export interface SortOption {
  field: string;
  order: 'asc' | 'desc';
}

export class SearchService {
  private client: Client;
  private defaultSize: number = 20;
  private maxSize: number = 100;

  constructor(client: Client) {
    this.client = client;
  }

  /**
   * Main search method
   */
  async search(query: SearchQuery): Promise<SearchResult> {
    const startTime = Date.now();
    
    try {
      // Build Elasticsearch query
      const searchBody = this.buildSearchQuery(query);
      
      // Execute search
      const response = await this.client.search({
        index: 'listings',
        body: searchBody,
        size: Math.min(query.size || this.defaultSize, this.maxSize),
        from: query.from || 0,
        track_total_hits: true
      });

      // Log search for analytics
      await this.logSearch(query, response);

      // Transform and return response
      return this.transformResponse(response, Date.now() - startTime);
    } catch (error) {
      logger.error('Search error:', error);
      throw error;
    }
  }

  /**
   * Build Elasticsearch query from search parameters
   */
  private buildSearchQuery(query: SearchQuery): any {
    const must: any[] = [];
    const filter: any[] = [];
    const should: any[] = [];
    const mustNot: any[] = [];

    // Text search with multi-match
    if (query.text) {
      must.push({
        multi_match: {
          query: query.text,
          fields: [
            'title^3',
            'title.autocomplete^2',
            'description^1',
            'brand.text^2.5',
            'brand.autocomplete^2',
            'category.text^1.5',
            'subcategory.text^1.5',
            'search_tags^2',
            'color.text^1',
            'materials^1'
          ],
          type: 'best_fields',
          fuzziness: 'AUTO',
          prefix_length: 2,
          operator: 'or',
          minimum_should_match: '75%'
        }
      });

      // Boost exact matches
      should.push({
        match_phrase: {
          title: {
            query: query.text,
            boost: 5
          }
        }
      });
    }

    // Apply filters
    if (query.filters) {
      // Brand filter
      if (query.filters.brand?.length) {
        filter.push({ 
          terms: { 
            brand: query.filters.brand.map(b => b.toLowerCase()) 
          } 
        });
      }

      // Category filter
      if (query.filters.category?.length) {
        filter.push({ 
          terms: { 
            category: query.filters.category 
          } 
        });
      }

      // Subcategory filter
      if (query.filters.subcategory?.length) {
        filter.push({ 
          terms: { 
            subcategory: query.filters.subcategory 
          } 
        });
      }

      // Price range filter
      if (query.filters.priceRange) {
        const priceFilter: any = { range: { 'price.amount': {} } };
        if (query.filters.priceRange.min !== undefined) {
          priceFilter.range['price.amount'].gte = query.filters.priceRange.min;
        }
        if (query.filters.priceRange.max !== undefined) {
          priceFilter.range['price.amount'].lte = query.filters.priceRange.max;
        }
        filter.push(priceFilter);
      }

      // Condition filter
      if (query.filters.condition?.length) {
        filter.push({ 
          terms: { 
            condition: query.filters.condition.map(c => c.toLowerCase()) 
          } 
        });
      }

      // Size filter
      if (query.filters.size?.length) {
        filter.push({ 
          terms: { 
            size: query.filters.size 
          } 
        });
      }

      // Color filter
      if (query.filters.color?.length) {
        filter.push({ 
          terms: { 
            color: query.filters.color.map(c => c.toLowerCase()) 
          } 
        });
      }

      // Platform filter
      if (query.filters.platform?.length) {
        filter.push({ 
          terms: { 
            'platform.name': query.filters.platform 
          } 
        });
      }

      // Authentication filter
      if (query.filters.authenticated === true) {
        filter.push({ 
          term: { 
            'authenticity.verified': true 
          } 
        });
      }

      // Seller filter
      if (query.filters.seller?.length) {
        filter.push({ 
          terms: { 
            'seller.id': query.filters.seller 
          } 
        });
      }

      // Location filter
      if (query.filters.location) {
        filter.push({
          geo_distance: {
            distance: query.filters.location.distance || '50km',
            'seller.location': {
              lat: query.filters.location.lat,
              lon: query.filters.location.lon
            }
          }
        });
      }

      // Stock filter
      if (query.filters.inStock === true) {
        filter.push({ 
          term: { 
            'availability.in_stock': true 
          } 
        });
      }

      // Free shipping filter
      if (query.filters.freeShipping === true) {
        filter.push({ 
          term: { 
            'shipping.free_shipping': true 
          } 
        });
      }

      // Materials filter
      if (query.filters.materials?.length) {
        filter.push({ 
          terms: { 
            materials: query.filters.materials.map(m => m.toLowerCase()) 
          } 
        });
      }

      // Gender filter
      if (query.filters.gender?.length) {
        filter.push({ 
          terms: { 
            gender: query.filters.gender 
          } 
        });
      }

      // Season filter
      if (query.filters.season?.length) {
        filter.push({ 
          terms: { 
            season: query.filters.season 
          } 
        });
      }
    }

    // Boost factors for relevance
    should.push({
      range: {
        created_at: {
          gte: 'now-7d',
          boost: 1.5
        }
      }
    });

    should.push({
      range: {
        quality_score: {
          gte: 0.8,
          boost: 2
        }
      }
    });

    should.push({
      range: {
        deal_score: {
          gte: 0.7,
          boost: 1.8
        }
      }
    });

    should.push({
      range: {
        'seller.rating': {
          gte: 4.5,
          boost: 1.2
        }
      }
    });

    // Build the complete query
    const searchBody: any = {
      query: {
        function_score: {
          query: {
            bool: {
              must: must.length > 0 ? must : [{ match_all: {} }],
              filter,
              should,
              must_not: mustNot,
              minimum_should_match: 0
            }
          },
          functions: [
            {
              field_value_factor: {
                field: 'boost_factor',
                factor: 1.2,
                modifier: 'sqrt',
                missing: 1
              }
            },
            {
              gauss: {
                created_at: {
                  origin: 'now',
                  scale: '30d',
                  decay: 0.5
                }
              },
              weight: 1.5
            }
          ],
          score_mode: 'sum',
          boost_mode: 'multiply'
        }
      }
    };

    // Add aggregations if requested
    if (query.includeAggregations !== false) {
      searchBody.aggs = this.buildAggregations(query);
    }

    // Add sorting
    searchBody.sort = this.buildSort(query.sort);

    // Add highlighting
    searchBody.highlight = {
      pre_tags: ['<mark>'],
      post_tags: ['</mark>'],
      fields: {
        title: {
          fragment_size: 200,
          number_of_fragments: 1
        },
        description: {
          fragment_size: 150,
          number_of_fragments: 2
        },
        brand: {},
        category: {}
      }
    };

    // Add source filtering for performance
    searchBody._source = {
      excludes: ['embedding']
    };

    return searchBody;
  }

  /**
   * Build aggregations for faceted search
   */
  private buildAggregations(query: SearchQuery): any {
    const aggs: any = {};

    // Default facets or requested facets
    const facetsToInclude = query.facets || [
      'brands', 'categories', 'conditions', 'sizes', 
      'colors', 'price_ranges', 'platforms'
    ];

    if (facetsToInclude.includes('brands')) {
      aggs.brands = {
        terms: { 
          field: 'brand',
          size: 20,
          order: { _count: 'desc' }
        }
      };
    }

    if (facetsToInclude.includes('categories')) {
      aggs.categories = {
        terms: { 
          field: 'category',
          size: 15
        },
        aggs: {
          subcategories: {
            terms: {
              field: 'subcategory',
              size: 10
            }
          }
        }
      };
    }

    if (facetsToInclude.includes('price_ranges')) {
      aggs.price_ranges = {
        range: {
          field: 'price.amount',
          ranges: [
            { key: 'Under $100', to: 100 },
            { key: '$100-$500', from: 100, to: 500 },
            { key: '$500-$1000', from: 500, to: 1000 },
            { key: '$1000-$5000', from: 1000, to: 5000 },
            { key: 'Over $5000', from: 5000 }
          ]
        }
      };

      aggs.price_stats = {
        stats: {
          field: 'price.amount'
        }
      };
    }

    if (facetsToInclude.includes('conditions')) {
      aggs.conditions = {
        terms: { 
          field: 'condition',
          size: 10
        }
      };
    }

    if (facetsToInclude.includes('sizes')) {
      aggs.sizes = {
        terms: { 
          field: 'size',
          size: 20
        }
      };
    }

    if (facetsToInclude.includes('colors')) {
      aggs.colors = {
        terms: { 
          field: 'color',
          size: 15
        }
      };
    }

    if (facetsToInclude.includes('platforms')) {
      aggs.platforms = {
        terms: { 
          field: 'platform.name',
          size: 10
        }
      };
    }

    // Add authentication status aggregation
    aggs.authentication = {
      terms: {
        field: 'authenticity.verified'
      }
    };

    // Add shipping options aggregation
    aggs.shipping_options = {
      filters: {
        filters: {
          free_shipping: { term: { 'shipping.free_shipping': true } },
          international: { term: { 'shipping.international': true } }
        }
      }
    };

    return aggs;
  }

  /**
   * Build sort options
   */
  private buildSort(sort?: string): any[] {
    const sortOptions: Record<string, any[]> = {
      relevance: ['_score', { created_at: 'desc' }],
      price_asc: [{ 'price.amount': 'asc' }, '_score'],
      price_desc: [{ 'price.amount': 'desc' }, '_score'],
      newest: [{ created_at: 'desc' }, '_score'],
      oldest: [{ created_at: 'asc' }, '_score'],
      deal_score: [{ deal_score: 'desc' }, '_score'],
      popularity: [{ popularity_score: 'desc' }, '_score'],
      rating: [{ 'seller.rating': 'desc' }, '_score']
    };

    return sortOptions[sort || 'relevance'] || sortOptions.relevance;
  }

  /**
   * Transform Elasticsearch response to SearchResult
   */
  private transformResponse(response: any, took: number): SearchResult {
    const result: SearchResult = {
      total: response.hits.total.value,
      hits: response.hits.hits.map((hit: any) => ({
        ...hit._source,
        _id: hit._id,
        _score: hit._score,
        _highlights: hit.highlight
      })),
      took,
      maxScore: response.hits.max_score
    };

    // Add facets if present
    if (response.aggregations) {
      result.facets = this.transformAggregations(response.aggregations);
    }

    return result;
  }

  /**
   * Transform aggregations to facets
   */
  private transformAggregations(aggregations: any): any {
    const facets: any = {};

    if (aggregations.brands) {
      facets.brands = aggregations.brands.buckets.map((bucket: any) => ({
        value: bucket.key,
        count: bucket.doc_count
      }));
    }

    if (aggregations.categories) {
      facets.categories = aggregations.categories.buckets.map((bucket: any) => ({
        value: bucket.key,
        count: bucket.doc_count,
        subcategories: bucket.subcategories?.buckets.map((sub: any) => ({
          value: sub.key,
          count: sub.doc_count
        }))
      }));
    }

    if (aggregations.price_ranges) {
      facets.priceRanges = aggregations.price_ranges.buckets.map((bucket: any) => ({
        label: bucket.key,
        from: bucket.from,
        to: bucket.to,
        count: bucket.doc_count
      }));
    }

    if (aggregations.price_stats) {
      facets.priceStats = aggregations.price_stats;
    }

    if (aggregations.conditions) {
      facets.conditions = aggregations.conditions.buckets.map((bucket: any) => ({
        value: bucket.key,
        count: bucket.doc_count
      }));
    }

    if (aggregations.sizes) {
      facets.sizes = aggregations.sizes.buckets.map((bucket: any) => ({
        value: bucket.key,
        count: bucket.doc_count
      }));
    }

    if (aggregations.colors) {
      facets.colors = aggregations.colors.buckets.map((bucket: any) => ({
        value: bucket.key,
        count: bucket.doc_count
      }));
    }

    if (aggregations.platforms) {
      facets.platforms = aggregations.platforms.buckets.map((bucket: any) => ({
        value: bucket.key,
        count: bucket.doc_count
      }));
    }

    if (aggregations.authentication) {
      facets.authentication = aggregations.authentication.buckets.map((bucket: any) => ({
        verified: bucket.key,
        count: bucket.doc_count
      }));
    }

    if (aggregations.shipping_options) {
      facets.shippingOptions = Object.entries(aggregations.shipping_options.buckets).map(
        ([key, value]: [string, any]) => ({
          option: key,
          count: value.doc_count
        })
      );
    }

    return facets;
  }

  /**
   * Log search for analytics
   */
  private async logSearch(query: SearchQuery, response: any): Promise<void> {
    try {
      await this.client.index({
        index: 'search_history',
        body: {
          user_id: query.userId,
          session_id: query.sessionId,
          query: query.text,
          filters: query.filters,
          results_count: response.hits.total.value,
          search_type: query.text ? 'text' : 'browse',
          response_time_ms: response.took,
          timestamp: new Date()
        }
      });
    } catch (error) {
      logger.warn('Failed to log search:', error);
    }
  }

  /**
   * Get similar items using more-like-this
   */
  async getSimilarItems(itemId: string, size: number = 10): Promise<SearchResult> {
    const startTime = Date.now();

    const response = await this.client.search({
      index: 'listings',
      body: {
        query: {
          more_like_this: {
            fields: ['title', 'description', 'brand', 'category', 'search_tags'],
            like: [
              {
                _index: 'listings',
                _id: itemId
              }
            ],
            min_term_freq: 1,
            max_query_terms: 12,
            min_doc_freq: 1
          }
        },
        size
      }
    });

    return this.transformResponse(response, Date.now() - startTime);
  }

  /**
   * Search with vector similarity
   */
  async vectorSearch(embedding: number[], size: number = 20): Promise<SearchResult> {
    const startTime = Date.now();

    const response = await this.client.search({
      index: 'listings',
      body: {
        query: {
          script_score: {
            query: { match_all: {} },
            script: {
              source: "cosineSimilarity(params.query_vector, 'embedding') + 1.0",
              params: {
                query_vector: embedding
              }
            }
          }
        },
        size
      }
    });

    return this.transformResponse(response, Date.now() - startTime);
  }
}