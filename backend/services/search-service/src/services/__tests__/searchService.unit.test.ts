import { SearchService, SearchQuery, SearchFilters } from '../searchService';
import { Client } from '@elastic/elasticsearch';
import { TestDataBuilder } from '../../../../tests/fixtures/testDataBuilder';

// Mock Elasticsearch client
jest.mock('@elastic/elasticsearch');

describe('SearchService - Unit Tests', () => {
  let searchService: SearchService;
  let mockClient: jest.Mocked<Client>;

  beforeEach(() => {
    mockClient = {
      search: jest.fn(),
      index: jest.fn(),
      cluster: {
        health: jest.fn()
      }
    } as any;

    searchService = new SearchService(mockClient as any);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('search', () => {
    it('should perform basic text search', async () => {
      const query: SearchQuery = {
        text: 'gucci bag',
        size: 20,
        from: 0
      };

      const mockResponse = {
        hits: {
          total: { value: 100 },
          max_score: 10.5,
          hits: [
            {
              _id: '1',
              _score: 10.5,
              _source: TestDataBuilder.listing({ brand: 'gucci' })
            }
          ]
        },
        took: 50
      };

      mockClient.search.mockResolvedValue(mockResponse as any);

      const result = await searchService.search(query);

      expect(mockClient.search).toHaveBeenCalledWith(
        expect.objectContaining({
          index: 'listings',
          size: 20,
          from: 0,
          track_total_hits: true
        })
      );

      expect(result.total).toBe(100);
      expect(result.hits).toHaveLength(1);
      expect(result.took).toBe(50);
    });

    it('should apply brand filters correctly', async () => {
      const query: SearchQuery = {
        text: 'bag',
        filters: {
          brand: ['gucci', 'prada']
        }
      };

      mockClient.search.mockResolvedValue({
        hits: {
          total: { value: 50 },
          hits: []
        },
        took: 30
      } as any);

      await searchService.search(query);

      const searchCall = mockClient.search.mock.calls[0][0] as any;
      const filters = searchCall.body.query.function_score.query.bool.filter;

      expect(filters).toContainEqual({
        terms: { brand: ['gucci', 'prada'] }
      });
    });

    it('should apply price range filter', async () => {
      const query: SearchQuery = {
        filters: {
          priceRange: {
            min: 100,
            max: 1000
          }
        }
      };

      mockClient.search.mockResolvedValue({
        hits: {
          total: { value: 25 },
          hits: []
        },
        took: 20
      } as any);

      await searchService.search(query);

      const searchCall = mockClient.search.mock.calls[0][0] as any;
      const filters = searchCall.body.query.function_score.query.bool.filter;

      expect(filters).toContainEqual({
        range: {
          'price.amount': {
            gte: 100,
            lte: 1000
          }
        }
      });
    });

    it('should apply multiple filters simultaneously', async () => {
      const query: SearchQuery = {
        text: 'luxury',
        filters: {
          brand: ['gucci'],
          condition: ['new', 'excellent'],
          authenticated: true,
          freeShipping: true
        }
      };

      mockClient.search.mockResolvedValue({
        hits: {
          total: { value: 10 },
          hits: []
        },
        took: 25
      } as any);

      await searchService.search(query);

      const searchCall = mockClient.search.mock.calls[0][0] as any;
      const filters = searchCall.body.query.function_score.query.bool.filter;

      expect(filters).toHaveLength(4);
      expect(filters).toContainEqual({
        terms: { brand: ['gucci'] }
      });
      expect(filters).toContainEqual({
        terms: { condition: ['new', 'excellent'] }
      });
      expect(filters).toContainEqual({
        term: { 'authenticity.verified': true }
      });
      expect(filters).toContainEqual({
        term: { 'shipping.free_shipping': true }
      });
    });

    it('should handle sorting options', async () => {
      const sortOptions = [
        { sort: 'price_asc', expected: [{ 'price.amount': 'asc' }, '_score'] },
        { sort: 'price_desc', expected: [{ 'price.amount': 'desc' }, '_score'] },
        { sort: 'newest', expected: [{ created_at: 'desc' }, '_score'] },
        { sort: 'relevance', expected: ['_score', { created_at: 'desc' }] }
      ];

      mockClient.search.mockResolvedValue({
        hits: { total: { value: 0 }, hits: [] },
        took: 10
      } as any);

      for (const option of sortOptions) {
        await searchService.search({ sort: option.sort });

        const searchCall = mockClient.search.mock.calls[mockClient.search.mock.calls.length - 1][0] as any;
        expect(searchCall.body.sort).toEqual(option.expected);
      }
    });

    it('should include aggregations by default', async () => {
      mockClient.search.mockResolvedValue({
        hits: { total: { value: 0 }, hits: [] },
        aggregations: {
          brands: { buckets: [] },
          categories: { buckets: [] }
        },
        took: 15
      } as any);

      await searchService.search({});

      const searchCall = mockClient.search.mock.calls[0][0] as any;
      expect(searchCall.body.aggs).toBeDefined();
      expect(searchCall.body.aggs.brands).toBeDefined();
      expect(searchCall.body.aggs.categories).toBeDefined();
      expect(searchCall.body.aggs.price_ranges).toBeDefined();
    });

    it('should handle location-based filtering', async () => {
      const query: SearchQuery = {
        filters: {
          location: {
            lat: 40.7128,
            lon: -74.0060,
            distance: '10km'
          }
        }
      };

      mockClient.search.mockResolvedValue({
        hits: { total: { value: 5 }, hits: [] },
        took: 20
      } as any);

      await searchService.search(query);

      const searchCall = mockClient.search.mock.calls[0][0] as any;
      const filters = searchCall.body.query.function_score.query.bool.filter;

      expect(filters).toContainEqual({
        geo_distance: {
          distance: '10km',
          'seller.location': {
            lat: 40.7128,
            lon: -74.0060
          }
        }
      });
    });

    it('should handle search errors gracefully', async () => {
      mockClient.search.mockRejectedValue(new Error('Elasticsearch error'));

      await expect(searchService.search({ text: 'test' })).rejects.toThrow('Elasticsearch error');
    });

    it('should apply boost factors for relevance', async () => {
      mockClient.search.mockResolvedValue({
        hits: { total: { value: 0 }, hits: [] },
        took: 10
      } as any);

      await searchService.search({ text: 'designer bag' });

      const searchCall = mockClient.search.mock.calls[0][0] as any;
      const should = searchCall.body.query.function_score.query.bool.should;

      // Check for recency boost
      expect(should).toContainEqual(
        expect.objectContaining({
          range: expect.objectContaining({
            created_at: expect.objectContaining({
              gte: 'now-7d',
              boost: 1.5
            })
          })
        })
      );

      // Check for quality score boost
      expect(should).toContainEqual(
        expect.objectContaining({
          range: expect.objectContaining({
            quality_score: expect.objectContaining({
              gte: 0.8,
              boost: 2
            })
          })
        })
      );
    });

    it('should exclude embedding field from source', async () => {
      mockClient.search.mockResolvedValue({
        hits: { total: { value: 0 }, hits: [] },
        took: 10
      } as any);

      await searchService.search({});

      const searchCall = mockClient.search.mock.calls[0][0] as any;
      expect(searchCall.body._source).toEqual({
        excludes: ['embedding']
      });
    });
  });

  describe('getSimilarItems', () => {
    it('should find similar items using more-like-this', async () => {
      const itemId = 'test-item-123';
      const mockResponse = {
        hits: {
          total: { value: 5 },
          hits: Array(5).fill(null).map((_, i) => ({
            _id: `similar-${i}`,
            _source: TestDataBuilder.listing()
          }))
        },
        took: 30
      };

      mockClient.search.mockResolvedValue(mockResponse as any);

      const result = await searchService.getSimilarItems(itemId, 5);

      expect(mockClient.search).toHaveBeenCalledWith({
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
          size: 5
        }
      });

      expect(result.total).toBe(5);
      expect(result.hits).toHaveLength(5);
    });
  });

  describe('vectorSearch', () => {
    it('should perform vector similarity search', async () => {
      const embedding = Array(768).fill(0.1);
      const mockResponse = {
        hits: {
          total: { value: 10 },
          hits: Array(10).fill(null).map((_, i) => ({
            _id: `vector-${i}`,
            _score: 0.9 - i * 0.05,
            _source: TestDataBuilder.listing()
          }))
        },
        took: 50
      };

      mockClient.search.mockResolvedValue(mockResponse as any);

      const result = await searchService.vectorSearch(embedding, 10);

      expect(mockClient.search).toHaveBeenCalledWith({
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
          size: 10
        }
      });

      expect(result.total).toBe(10);
      expect(result.hits).toHaveLength(10);
    });
  });

  describe('buildSearchQuery', () => {
    it('should handle empty query', async () => {
      mockClient.search.mockResolvedValue({
        hits: { total: { value: 0 }, hits: [] },
        took: 10
      } as any);

      await searchService.search({});

      const searchCall = mockClient.search.mock.calls[0][0] as any;
      const must = searchCall.body.query.function_score.query.bool.must;

      expect(must).toContainEqual({ match_all: {} });
    });

    it('should apply fuzzy matching for text search', async () => {
      mockClient.search.mockResolvedValue({
        hits: { total: { value: 0 }, hits: [] },
        took: 10
      } as any);

      await searchService.search({ text: 'guchi' }); // Misspelled

      const searchCall = mockClient.search.mock.calls[0][0] as any;
      const must = searchCall.body.query.function_score.query.bool.must;

      expect(must[0].multi_match).toMatchObject({
        query: 'guchi',
        fuzziness: 'AUTO',
        prefix_length: 2
      });
    });

    it('should boost exact phrase matches', async () => {
      mockClient.search.mockResolvedValue({
        hits: { total: { value: 0 }, hits: [] },
        took: 10
      } as any);

      await searchService.search({ text: 'gucci marmont bag' });

      const searchCall = mockClient.search.mock.calls[0][0] as any;
      const should = searchCall.body.query.function_score.query.bool.should;

      expect(should).toContainEqual({
        match_phrase: {
          title: {
            query: 'gucci marmont bag',
            boost: 5
          }
        }
      });
    });
  });

  describe('transformResponse', () => {
    it('should transform facets correctly', async () => {
      const mockResponse = {
        hits: {
          total: { value: 0 },
          hits: []
        },
        aggregations: {
          brands: {
            buckets: [
              { key: 'gucci', doc_count: 50 },
              { key: 'prada', doc_count: 30 }
            ]
          },
          price_ranges: {
            buckets: [
              { key: 'Under $100', from: 0, to: 100, doc_count: 20 },
              { key: '$100-$500', from: 100, to: 500, doc_count: 40 }
            ]
          }
        },
        took: 15
      };

      mockClient.search.mockResolvedValue(mockResponse as any);

      const result = await searchService.search({});

      expect(result.facets).toBeDefined();
      expect(result.facets.brands).toEqual([
        { value: 'gucci', count: 50 },
        { value: 'prada', count: 30 }
      ]);
      expect(result.facets.priceRanges).toEqual([
        { label: 'Under $100', from: 0, to: 100, count: 20 },
        { label: '$100-$500', from: 100, to: 500, count: 40 }
      ]);
    });

    it('should include highlights in results', async () => {
      const mockResponse = {
        hits: {
          total: { value: 1 },
          hits: [{
            _id: '1',
            _score: 10,
            _source: TestDataBuilder.listing(),
            highlight: {
              title: ['<mark>Gucci</mark> Marmont Bag'],
              description: ['Authentic <mark>Gucci</mark> bag']
            }
          }]
        },
        took: 20
      };

      mockClient.search.mockResolvedValue(mockResponse as any);

      const result = await searchService.search({ text: 'gucci' });

      expect(result.hits[0]._highlights).toEqual({
        title: ['<mark>Gucci</mark> Marmont Bag'],
        description: ['Authentic <mark>Gucci</mark> bag']
      });
    });
  });
});