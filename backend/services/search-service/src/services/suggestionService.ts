import { Client } from '@elastic/elasticsearch';
import { logger } from '../utils/logger';

export interface SearchSuggestions {
  brands: string[];
  categories: string[];
  products: string[];
  queries: string[];
  popular: PopularSearch[];
  recommended: string[];
  spellCorrection?: string;
}

export interface PopularSearch {
  query: string;
  count: number;
  trend: 'up' | 'down' | 'stable';
}

export interface AutocompleteOptions {
  field?: string;
  size?: number;
  fuzzy?: boolean;
  context?: any;
}

export class SuggestionService {
  private client: Client;
  private popularSearchCache: Map<string, PopularSearch[]> = new Map();
  private cacheTimeout: number = 3600000; // 1 hour

  constructor(client: Client) {
    this.client = client;
  }

  /**
   * Get autocomplete suggestions for a prefix
   */
  async autocomplete(
    prefix: string, 
    options: AutocompleteOptions = {}
  ): Promise<string[]> {
    const {
      field = 'title',
      size = 10,
      fuzzy = true
    } = options;

    if (!prefix || prefix.length < 2) {
      return [];
    }

    try {
      const response = await this.client.search({
        index: 'listings',
        body: {
          size: 0,
          suggest: {
            autocomplete: {
              prefix: prefix.toLowerCase(),
              completion: {
                field: `${field}.autocomplete`,
                size,
                skip_duplicates: true,
                fuzzy: fuzzy ? {
                  fuzziness: 'AUTO',
                  transpositions: true,
                  min_length: 3
                } : undefined,
                contexts: options.context
              }
            }
          }
        }
      });

      if (response.suggest?.autocomplete?.[0]?.options) {
        return response.suggest.autocomplete[0].options
          .map((option: any) => option.text)
          .filter((text: string) => text && text.length > 0);
      }

      return [];
    } catch (error) {
      logger.error('Autocomplete error:', error);
      return [];
    }
  }

  /**
   * Get comprehensive search suggestions
   */
  async getSearchSuggestions(query: string): Promise<SearchSuggestions> {
    if (!query || query.trim().length === 0) {
      return this.getDefaultSuggestions();
    }

    const [
      brands,
      categories,
      products,
      queries,
      popular,
      spellCorrection
    ] = await Promise.all([
      this.suggestBrands(query),
      this.suggestCategories(query),
      this.suggestProducts(query),
      this.suggestQueries(query),
      this.getPopularSearches(query),
      this.spellCheck(query)
    ]);

    const recommended = await this.getRecommendedSearches(query);

    return {
      brands,
      categories,
      products,
      queries,
      popular,
      recommended,
      spellCorrection: spellCorrection !== query ? spellCorrection : undefined
    };
  }

  /**
   * Suggest brands based on input
   */
  private async suggestBrands(query: string): Promise<string[]> {
    try {
      const response = await this.client.search({
        index: 'brands',
        body: {
          size: 0,
          query: {
            multi_match: {
              query: query.toLowerCase(),
              fields: ['name.autocomplete', 'name.text'],
              type: 'best_fields',
              fuzziness: 'AUTO'
            }
          },
          aggs: {
            top_brands: {
              terms: {
                field: 'name',
                size: 5,
                order: { _score: 'desc' }
              }
            }
          }
        }
      });

      if (response.aggregations?.top_brands?.buckets) {
        return response.aggregations.top_brands.buckets
          .map((bucket: any) => bucket.key);
      }

      return [];
    } catch (error) {
      logger.error('Brand suggestion error:', error);
      return [];
    }
  }

  /**
   * Suggest categories based on input
   */
  private async suggestCategories(query: string): Promise<string[]> {
    try {
      const response = await this.client.search({
        index: 'listings',
        body: {
          size: 0,
          query: {
            multi_match: {
              query,
              fields: ['category.text', 'subcategory.text'],
              type: 'best_fields'
            }
          },
          aggs: {
            categories: {
              terms: {
                field: 'category',
                size: 5
              }
            }
          }
        }
      });

      if (response.aggregations?.categories?.buckets) {
        return response.aggregations.categories.buckets
          .map((bucket: any) => bucket.key);
      }

      return [];
    } catch (error) {
      logger.error('Category suggestion error:', error);
      return [];
    }
  }

  /**
   * Suggest product names based on input
   */
  private async suggestProducts(query: string): Promise<string[]> {
    try {
      const response = await this.client.search({
        index: 'products',
        body: {
          size: 5,
          _source: ['name'],
          query: {
            multi_match: {
              query,
              fields: ['name.autocomplete', 'name^2'],
              type: 'best_fields',
              fuzziness: 'AUTO'
            }
          }
        }
      });

      return response.hits.hits
        .map((hit: any) => hit._source.name)
        .filter((name: string) => name && name.length > 0);
    } catch (error) {
      logger.error('Product suggestion error:', error);
      return [];
    }
  }

  /**
   * Suggest search queries based on search history
   */
  private async suggestQueries(query: string): Promise<string[]> {
    try {
      const response = await this.client.search({
        index: 'search_history',
        body: {
          size: 0,
          query: {
            bool: {
              must: [
                {
                  match: {
                    'query.keyword': {
                      query: query.toLowerCase(),
                      fuzziness: 'AUTO'
                    }
                  }
                },
                {
                  range: {
                    results_count: { gt: 0 }
                  }
                }
              ]
            }
          },
          aggs: {
            popular_queries: {
              terms: {
                field: 'query.keyword',
                size: 5,
                order: { _count: 'desc' }
              }
            }
          }
        }
      });

      if (response.aggregations?.popular_queries?.buckets) {
        return response.aggregations.popular_queries.buckets
          .map((bucket: any) => bucket.key)
          .filter((q: string) => q !== query.toLowerCase());
      }

      return [];
    } catch (error) {
      logger.error('Query suggestion error:', error);
      return [];
    }
  }

  /**
   * Get popular searches
   */
  async getPopularSearches(prefix?: string): Promise<PopularSearch[]> {
    const cacheKey = prefix || 'all';
    
    // Check cache
    if (this.popularSearchCache.has(cacheKey)) {
      const cached = this.popularSearchCache.get(cacheKey);
      if (cached) return cached;
    }

    try {
      const mustClauses: any[] = [
        {
          range: {
            timestamp: {
              gte: 'now-7d'
            }
          }
        }
      ];

      if (prefix) {
        mustClauses.push({
          prefix: {
            'query.keyword': prefix.toLowerCase()
          }
        });
      }

      const response = await this.client.search({
        index: 'search_history',
        body: {
          size: 0,
          query: {
            bool: {
              must: mustClauses,
              must_not: {
                term: {
                  results_count: 0
                }
              }
            }
          },
          aggs: {
            popular: {
              terms: {
                field: 'query.keyword',
                size: 10,
                order: { _count: 'desc' }
              },
              aggs: {
                weekly_trend: {
                  date_histogram: {
                    field: 'timestamp',
                    calendar_interval: 'day',
                    min_doc_count: 0
                  }
                }
              }
            }
          }
        }
      });

      const popular: PopularSearch[] = [];

      if (response.aggregations?.popular?.buckets) {
        for (const bucket of response.aggregations.popular.buckets) {
          const trend = this.calculateTrend(bucket.weekly_trend.buckets);
          popular.push({
            query: bucket.key,
            count: bucket.doc_count,
            trend
          });
        }
      }

      // Cache results
      this.popularSearchCache.set(cacheKey, popular);
      setTimeout(() => {
        this.popularSearchCache.delete(cacheKey);
      }, this.cacheTimeout);

      return popular;
    } catch (error) {
      logger.error('Popular searches error:', error);
      return [];
    }
  }

  /**
   * Get recommended searches based on user behavior
   */
  private async getRecommendedSearches(query: string): Promise<string[]> {
    try {
      // Get items that users who searched for this query also searched for
      const response = await this.client.search({
        index: 'search_history',
        body: {
          size: 0,
          query: {
            term: {
              'query.keyword': query.toLowerCase()
            }
          },
          aggs: {
            users: {
              terms: {
                field: 'user_id',
                size: 100
              },
              aggs: {
                other_searches: {
                  top_hits: {
                    size: 1,
                    _source: ['query']
                  }
                }
              }
            }
          }
        }
      });

      const recommendations = new Set<string>();

      if (response.aggregations?.users?.buckets) {
        for (const userBucket of response.aggregations.users.buckets) {
          if (userBucket.other_searches?.hits?.hits) {
            for (const hit of userBucket.other_searches.hits.hits) {
              const otherQuery = hit._source.query;
              if (otherQuery && otherQuery !== query.toLowerCase()) {
                recommendations.add(otherQuery);
              }
            }
          }
        }
      }

      return Array.from(recommendations).slice(0, 5);
    } catch (error) {
      logger.error('Recommendation error:', error);
      return [];
    }
  }

  /**
   * Spell check and correction
   */
  async spellCheck(query: string): Promise<string> {
    if (!query || query.length < 3) {
      return query;
    }

    try {
      const response = await this.client.search({
        index: 'listings',
        body: {
          size: 0,
          suggest: {
            spell_suggestion: {
              text: query.toLowerCase(),
              phrase: {
                field: 'title',
                size: 1,
                max_errors: 2,
                confidence: 0.7,
                collate: {
                  query: {
                    source: {
                      match: {
                        title: '{{suggestion}}'
                      }
                    }
                  },
                  prune: true
                },
                direct_generator: [{
                  field: 'title',
                  suggest_mode: 'popular',
                  min_word_length: 3,
                  prefix_length: 2,
                  max_edits: 2
                }]
              }
            }
          }
        }
      });

      if (response.suggest?.spell_suggestion?.[0]?.options?.length > 0) {
        const suggestion = response.suggest.spell_suggestion[0].options[0];
        if (suggestion.collate_match) {
          return suggestion.text;
        }
      }

      return query;
    } catch (error) {
      logger.error('Spell check error:', error);
      return query;
    }
  }

  /**
   * Get "did you mean" suggestions
   */
  async getDidYouMean(query: string): Promise<string | null> {
    const corrected = await this.spellCheck(query);
    
    if (corrected !== query) {
      // Verify the correction returns results
      const testResponse = await this.client.search({
        index: 'listings',
        body: {
          size: 0,
          query: {
            match: {
              title: corrected
            }
          }
        }
      });

      if (testResponse.hits.total.value > 0) {
        return corrected;
      }
    }

    return null;
  }

  /**
   * Get trending searches
   */
  async getTrendingSearches(hours: number = 24): Promise<PopularSearch[]> {
    try {
      const response = await this.client.search({
        index: 'search_history',
        body: {
          size: 0,
          query: {
            range: {
              timestamp: {
                gte: `now-${hours}h`
              }
            }
          },
          aggs: {
            trending: {
              significant_terms: {
                field: 'query.keyword',
                size: 10,
                gnd: {},
                min_doc_count: 5
              }
            }
          }
        }
      });

      const trending: PopularSearch[] = [];

      if (response.aggregations?.trending?.buckets) {
        for (const bucket of response.aggregations.trending.buckets) {
          trending.push({
            query: bucket.key,
            count: bucket.doc_count,
            trend: 'up' // Significant terms are trending by definition
          });
        }
      }

      return trending;
    } catch (error) {
      logger.error('Trending searches error:', error);
      return [];
    }
  }

  /**
   * Get search suggestions for empty query
   */
  private async getDefaultSuggestions(): Promise<SearchSuggestions> {
    const [popular, trending] = await Promise.all([
      this.getPopularSearches(),
      this.getTrendingSearches(6)
    ]);

    // Get top brands
    const brandsResponse = await this.client.search({
      index: 'brands',
      body: {
        size: 5,
        _source: ['name'],
        sort: [{ popularity_score: 'desc' }]
      }
    });

    const brands = brandsResponse.hits.hits
      .map((hit: any) => hit._source.name);

    // Get top categories
    const categoriesResponse = await this.client.search({
      index: 'listings',
      body: {
        size: 0,
        aggs: {
          top_categories: {
            terms: {
              field: 'category',
              size: 5,
              order: { _count: 'desc' }
            }
          }
        }
      }
    });

    const categories = categoriesResponse.aggregations?.top_categories?.buckets
      ?.map((bucket: any) => bucket.key) || [];

    return {
      brands,
      categories,
      products: [],
      queries: trending.map(t => t.query),
      popular,
      recommended: popular.slice(0, 5).map(p => p.query)
    };
  }

  /**
   * Calculate trend from time series data
   */
  private calculateTrend(buckets: any[]): 'up' | 'down' | 'stable' {
    if (!buckets || buckets.length < 2) {
      return 'stable';
    }

    const recentCount = buckets.slice(-3).reduce((sum, b) => sum + b.doc_count, 0);
    const previousCount = buckets.slice(0, -3).reduce((sum, b) => sum + b.doc_count, 0);

    const change = recentCount - previousCount;
    const changePercent = previousCount > 0 ? (change / previousCount) * 100 : 0;

    if (changePercent > 20) return 'up';
    if (changePercent < -20) return 'down';
    return 'stable';
  }

  /**
   * Index user feedback on suggestions
   */
  async recordSuggestionFeedback(
    suggestionType: string,
    suggestion: string,
    accepted: boolean,
    userId?: string
  ): Promise<void> {
    try {
      await this.client.index({
        index: 'suggestion_feedback',
        body: {
          type: suggestionType,
          suggestion,
          accepted,
          user_id: userId,
          timestamp: new Date()
        }
      });
    } catch (error) {
      logger.warn('Failed to record suggestion feedback:', error);
    }
  }
}