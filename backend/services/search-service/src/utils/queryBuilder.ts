// Define SearchFilters interface locally to avoid path issues
interface SearchFilters {
  brand?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  condition?: string;
  size?: string;
  color?: string;
  platform?: string;
  isAuthenticated?: boolean;
}

interface QueryBuilderOptions {
  query?: string;
  filters?: SearchFilters;
  sort?: string;
}

export const buildSearchQuery = (options: QueryBuilderOptions): any => {
  const { query, filters = {}, sort = 'relevance' } = options;
  
  // Build the main query
  const must: any[] = [];
  const filter: any[] = [];
  
  // Text search query
  if (query && query.trim() !== '') {
    must.push({
      multi_match: {
        query: query.trim(),
        fields: [
          'title^3',        // Title has highest weight
          'brand^2',        // Brand is important
          'description',    // Description has normal weight
          'category',
          'materials',
        ],
        type: 'best_fields',
        fuzziness: 'AUTO',
        prefix_length: 2,
      },
    });
  }
  
  // Apply filters
  if (filters.brand) {
    filter.push({ term: { brand: filters.brand } });
  }
  
  if (filters.category) {
    filter.push({ term: { category: filters.category } });
  }
  
  if (filters.condition) {
    filter.push({ term: { condition: filters.condition } });
  }
  
  if (filters.size) {
    filter.push({ term: { size: filters.size } });
  }
  
  if (filters.color) {
    filter.push({ term: { color: filters.color } });
  }
  
  if (filters.platform) {
    filter.push({ term: { platform: filters.platform } });
  }
  
  if (filters.isAuthenticated !== undefined) {
    filter.push({ term: { isAuthenticated: filters.isAuthenticated } });
  }
  
  // Price range filter
  if (filters.minPrice || filters.maxPrice) {
    const priceFilter: any = { range: { price: {} } };
    if (filters.minPrice) priceFilter.range.price.gte = filters.minPrice;
    if (filters.maxPrice) priceFilter.range.price.lte = filters.maxPrice;
    filter.push(priceFilter);
  }
  
  // Exclude sold items by default
  filter.push({ term: { isSold: false } });
  
  // Build the complete query
  const searchQuery: any = {
    query: {
      bool: {
        ...(must.length > 0 && { must }),
        ...(filter.length > 0 && { filter }),
      },
    },
  };
  
  // Add sorting
  searchQuery.sort = getSortClause(sort);
  
  // Add aggregations for faceted search
  searchQuery.aggs = {
    brands: {
      terms: {
        field: 'brand',
        size: 20,
      },
    },
    categories: {
      terms: {
        field: 'category',
        size: 15,
      },
    },
    conditions: {
      terms: {
        field: 'condition',
        size: 10,
      },
    },
    platforms: {
      terms: {
        field: 'platform',
        size: 10,
      },
    },
    colors: {
      terms: {
        field: 'color',
        size: 15,
      },
    },
    sizes: {
      terms: {
        field: 'size',
        size: 20,
      },
    },
    priceRanges: {
      range: {
        field: 'price',
        ranges: [
          { key: 'under100', to: 100 },
          { key: '100to500', from: 100, to: 500 },
          { key: '500to1000', from: 500, to: 1000 },
          { key: '1000to5000', from: 1000, to: 5000 },
          { key: '5000plus', from: 5000 },
        ],
      },
    },
    avgPrice: {
      avg: {
        field: 'price',
      },
    },
    minPrice: {
      min: {
        field: 'price',
      },
    },
    maxPrice: {
      max: {
        field: 'price',
      },
    },
  };
  
  // Add highlighting for search results
  if (query) {
    searchQuery.highlight = {
      fields: {
        title: { number_of_fragments: 0 },
        description: { number_of_fragments: 2, fragment_size: 150 },
      },
      pre_tags: ['<mark>'],
      post_tags: ['</mark>'],
    };
  }
  
  return searchQuery;
};

const getSortClause = (sort: string): any[] => {
  switch (sort) {
    case 'price_asc':
      return [{ price: 'asc' }, '_score'];
    case 'price_desc':
      return [{ price: 'desc' }, '_score'];
    case 'newest':
      return [{ createdAt: 'desc' }, '_score'];
    case 'oldest':
      return [{ createdAt: 'asc' }, '_score'];
    case 'deal_score':
      return [{ dealScore: 'desc' }, '_score'];
    case 'popular':
      return [{ viewCount: 'desc' }, '_score'];
    case 'favorites':
      return [{ favoriteCount: 'desc' }, '_score'];
    case 'relevance':
    default:
      return ['_score', { createdAt: 'desc' }];
  }
};

export const buildSimilarItemsQuery = (listing: any, limit: number = 10): any => {
  return {
    query: {
      bool: {
        must_not: [
          { term: { id: listing.id } }, // Exclude the current item
        ],
        should: [
          // Same brand is highly relevant
          {
            term: {
              brand: {
                value: listing.brand,
                boost: 3.0,
              },
            },
          },
          // Same category
          {
            term: {
              category: {
                value: listing.category,
                boost: 2.0,
              },
            },
          },
          // Similar price range (within 30%)
          {
            range: {
              price: {
                gte: listing.price * 0.7,
                lte: listing.price * 1.3,
                boost: 1.5,
              },
            },
          },
          // Same condition
          {
            term: {
              condition: {
                value: listing.condition,
                boost: 1.0,
              },
            },
          },
          // Text similarity on title
          {
            more_like_this: {
              fields: ['title', 'description'],
              like: listing.title,
              min_term_freq: 1,
              max_query_terms: 12,
              boost: 1.5,
            },
          },
        ],
        filter: [
          { term: { isSold: false } }, // Only show available items
        ],
      },
    },
    size: limit,
  };
};

export const buildAutoCompleteQuery = (prefix: string): any => {
  return {
    suggest: {
      title_suggestion: {
        prefix: prefix,
        completion: {
          field: 'title.suggest',
          size: 5,
          fuzzy: {
            fuzziness: 'AUTO',
            prefix_length: 2,
          },
        },
      },
    },
    _source: false,
  };
};