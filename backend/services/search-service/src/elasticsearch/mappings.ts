export const listingMapping = {
  settings: {
    number_of_shards: 3,
    number_of_replicas: 1,
    analysis: {
      analyzer: {
        autocomplete: {
          tokenizer: 'autocomplete',
          filter: ['lowercase']
        },
        autocomplete_search: {
          tokenizer: 'lowercase'
        },
        text_analyzer: {
          tokenizer: 'standard',
          filter: ['lowercase', 'stop', 'snowball']
        }
      },
      tokenizer: {
        autocomplete: {
          type: 'edge_ngram',
          min_gram: 2,
          max_gram: 10,
          token_chars: ['letter', 'digit']
        }
      },
      normalizer: {
        lowercase_normalizer: {
          type: 'custom',
          filter: ['lowercase']
        }
      }
    }
  },
  mappings: {
    properties: {
      id: { type: 'keyword' },
      title: {
        type: 'text',
        analyzer: 'text_analyzer',
        fields: {
          keyword: { type: 'keyword', normalizer: 'lowercase_normalizer' },
          autocomplete: { type: 'text', analyzer: 'autocomplete', search_analyzer: 'autocomplete_search' },
          raw: { type: 'keyword' }
        }
      },
      description: { 
        type: 'text',
        analyzer: 'text_analyzer'
      },
      brand: {
        type: 'keyword',
        normalizer: 'lowercase_normalizer',
        fields: {
          text: { type: 'text' },
          autocomplete: { type: 'text', analyzer: 'autocomplete', search_analyzer: 'autocomplete_search' }
        }
      },
      category: { 
        type: 'keyword',
        fields: {
          text: { type: 'text' }
        }
      },
      subcategory: { 
        type: 'keyword',
        fields: {
          text: { type: 'text' }
        }
      },
      price: {
        type: 'object',
        properties: {
          amount: { type: 'float' },
          currency: { type: 'keyword' },
          original: { type: 'float' },
          discount_percentage: { type: 'float' }
        }
      },
      condition: { 
        type: 'keyword',
        normalizer: 'lowercase_normalizer'
      },
      size: { 
        type: 'keyword',
        fields: {
          text: { type: 'text' }
        }
      },
      color: { 
        type: 'keyword',
        normalizer: 'lowercase_normalizer',
        fields: {
          text: { type: 'text' }
        }
      },
      materials: { 
        type: 'keyword',
        normalizer: 'lowercase_normalizer'
      },
      measurements: {
        type: 'object',
        properties: {
          length: { type: 'float' },
          width: { type: 'float' },
          height: { type: 'float' },
          weight: { type: 'float' },
          unit: { type: 'keyword' }
        }
      },
      images: {
        type: 'nested',
        properties: {
          url: { type: 'keyword' },
          thumbnail: { type: 'keyword' },
          medium: { type: 'keyword' },
          large: { type: 'keyword' },
          is_primary: { type: 'boolean' },
          alt_text: { type: 'text' }
        }
      },
      seller: {
        type: 'object',
        properties: {
          id: { type: 'keyword' },
          name: { 
            type: 'text',
            fields: {
              keyword: { type: 'keyword' }
            }
          },
          rating: { type: 'float' },
          reviews_count: { type: 'integer' },
          verified: { type: 'boolean' },
          location: {
            type: 'geo_point'
          },
          country: { type: 'keyword' },
          response_time: { type: 'integer' }
        }
      },
      platform: {
        type: 'object',
        properties: {
          name: { type: 'keyword' },
          listing_id: { type: 'keyword' },
          url: { type: 'keyword' },
          last_synced: { type: 'date' }
        }
      },
      authenticity: {
        type: 'object',
        properties: {
          verified: { type: 'boolean' },
          certificate: { type: 'keyword' },
          verified_by: { type: 'keyword' },
          verification_date: { type: 'date' }
        }
      },
      shipping: {
        type: 'object',
        properties: {
          available: { type: 'boolean' },
          cost: { type: 'float' },
          free_shipping: { type: 'boolean' },
          estimated_days: { type: 'integer' },
          international: { type: 'boolean' },
          locations: { type: 'keyword' }
        }
      },
      availability: {
        type: 'object',
        properties: {
          in_stock: { type: 'boolean' },
          quantity: { type: 'integer' },
          status: { type: 'keyword' }
        }
      },
      created_at: { type: 'date' },
      updated_at: { type: 'date' },
      scraped_at: { type: 'date' },
      listed_at: { type: 'date' },
      
      // ML/AI fields
      embedding: {
        type: 'dense_vector',
        dims: 768,
        index: true,
        similarity: 'cosine'
      },
      quality_score: { type: 'float' },
      deal_score: { type: 'float' },
      popularity_score: { type: 'float' },
      
      // Search optimization fields
      search_tags: { type: 'keyword' },
      boost_factor: { type: 'float' },
      click_count: { type: 'integer' },
      view_count: { type: 'integer' },
      wishlist_count: { type: 'integer' },
      
      // Additional metadata
      gender: { type: 'keyword' },
      season: { type: 'keyword' },
      year: { type: 'integer' },
      style: { type: 'keyword' },
      occasion: { type: 'keyword' }
    }
  }
};

export const productMapping = {
  settings: {
    number_of_shards: 2,
    number_of_replicas: 1,
    analysis: {
      analyzer: {
        autocomplete: {
          tokenizer: 'autocomplete',
          filter: ['lowercase']
        },
        autocomplete_search: {
          tokenizer: 'lowercase'
        }
      },
      tokenizer: {
        autocomplete: {
          type: 'edge_ngram',
          min_gram: 2,
          max_gram: 10,
          token_chars: ['letter', 'digit']
        }
      }
    }
  },
  mappings: {
    properties: {
      id: { type: 'keyword' },
      sku: { type: 'keyword' },
      name: {
        type: 'text',
        fields: {
          keyword: { type: 'keyword' },
          autocomplete: { type: 'text', analyzer: 'autocomplete', search_analyzer: 'autocomplete_search' }
        }
      },
      brand: {
        type: 'keyword',
        fields: {
          text: { type: 'text' },
          autocomplete: { type: 'text', analyzer: 'autocomplete', search_analyzer: 'autocomplete_search' }
        }
      },
      model: { type: 'keyword' },
      category: { type: 'keyword' },
      subcategory: { type: 'keyword' },
      description: { type: 'text' },
      features: { type: 'text' },
      specifications: {
        type: 'object',
        enabled: false
      },
      variants: {
        type: 'nested',
        properties: {
          id: { type: 'keyword' },
          size: { type: 'keyword' },
          color: { type: 'keyword' },
          price: { type: 'float' },
          stock: { type: 'integer' }
        }
      },
      price_range: {
        type: 'object',
        properties: {
          min: { type: 'float' },
          max: { type: 'float' },
          average: { type: 'float' }
        }
      },
      retail_price: { type: 'float' },
      release_date: { type: 'date' },
      discontinued: { type: 'boolean' },
      embedding: {
        type: 'dense_vector',
        dims: 768,
        index: true,
        similarity: 'cosine'
      },
      popularity_rank: { type: 'integer' },
      search_volume: { type: 'integer' },
      created_at: { type: 'date' },
      updated_at: { type: 'date' }
    }
  }
};

export const brandMapping = {
  settings: {
    number_of_shards: 1,
    number_of_replicas: 1,
    analysis: {
      analyzer: {
        autocomplete: {
          tokenizer: 'autocomplete',
          filter: ['lowercase']
        },
        autocomplete_search: {
          tokenizer: 'lowercase'
        }
      },
      tokenizer: {
        autocomplete: {
          type: 'edge_ngram',
          min_gram: 1,
          max_gram: 15,
          token_chars: ['letter', 'digit']
        }
      }
    }
  },
  mappings: {
    properties: {
      id: { type: 'keyword' },
      name: {
        type: 'keyword',
        fields: {
          text: { type: 'text' },
          autocomplete: { type: 'text', analyzer: 'autocomplete', search_analyzer: 'autocomplete_search' }
        }
      },
      display_name: { type: 'text' },
      logo_url: { type: 'keyword' },
      description: { type: 'text' },
      country: { type: 'keyword' },
      founded_year: { type: 'integer' },
      website: { type: 'keyword' },
      categories: { type: 'keyword' },
      price_tier: { type: 'keyword' },
      popularity_score: { type: 'float' },
      listing_count: { type: 'integer' },
      average_price: { type: 'float' },
      is_luxury: { type: 'boolean' },
      is_verified: { type: 'boolean' },
      created_at: { type: 'date' },
      updated_at: { type: 'date' }
    }
  }
};

export const sellerMapping = {
  settings: {
    number_of_shards: 2,
    number_of_replicas: 1
  },
  mappings: {
    properties: {
      id: { type: 'keyword' },
      username: {
        type: 'keyword',
        fields: {
          text: { type: 'text' }
        }
      },
      display_name: { type: 'text' },
      email: { type: 'keyword' },
      platform: { type: 'keyword' },
      platform_seller_id: { type: 'keyword' },
      rating: { type: 'float' },
      reviews_count: { type: 'integer' },
      total_sales: { type: 'integer' },
      response_time_hours: { type: 'float' },
      ship_time_days: { type: 'float' },
      location: {
        type: 'geo_point'
      },
      country: { type: 'keyword' },
      city: { type: 'keyword' },
      verified: { type: 'boolean' },
      professional: { type: 'boolean' },
      specialties: { type: 'keyword' },
      join_date: { type: 'date' },
      last_active: { type: 'date' },
      listing_count: { type: 'integer' },
      sold_count: { type: 'integer' },
      return_rate: { type: 'float' },
      acceptance_rate: { type: 'float' },
      created_at: { type: 'date' },
      updated_at: { type: 'date' }
    }
  }
};

export const searchHistoryMapping = {
  settings: {
    number_of_shards: 2,
    number_of_replicas: 0
  },
  mappings: {
    properties: {
      id: { type: 'keyword' },
      user_id: { type: 'keyword' },
      session_id: { type: 'keyword' },
      query: {
        type: 'text',
        fields: {
          keyword: { type: 'keyword' }
        }
      },
      filters: {
        type: 'object',
        enabled: false
      },
      results_count: { type: 'integer' },
      clicked_results: { type: 'keyword' },
      search_type: { type: 'keyword' },
      device_type: { type: 'keyword' },
      location: {
        type: 'geo_point'
      },
      response_time_ms: { type: 'integer' },
      timestamp: { type: 'date' }
    }
  }
};

export const userPreferencesMapping = {
  settings: {
    number_of_shards: 1,
    number_of_replicas: 1
  },
  mappings: {
    properties: {
      user_id: { type: 'keyword' },
      preferred_brands: { type: 'keyword' },
      preferred_categories: { type: 'keyword' },
      preferred_sizes: { type: 'keyword' },
      preferred_colors: { type: 'keyword' },
      price_range: {
        type: 'object',
        properties: {
          min: { type: 'float' },
          max: { type: 'float' }
        }
      },
      excluded_brands: { type: 'keyword' },
      excluded_materials: { type: 'keyword' },
      search_history: {
        type: 'nested',
        properties: {
          query: { type: 'keyword' },
          timestamp: { type: 'date' },
          result_clicked: { type: 'boolean' }
        }
      },
      wishlist_items: { type: 'keyword' },
      purchased_items: { type: 'keyword' },
      viewed_items: {
        type: 'nested',
        properties: {
          item_id: { type: 'keyword' },
          timestamp: { type: 'date' },
          duration_seconds: { type: 'integer' }
        }
      },
      notification_preferences: {
        type: 'object',
        properties: {
          price_drops: { type: 'boolean' },
          new_arrivals: { type: 'boolean' },
          back_in_stock: { type: 'boolean' },
          recommendations: { type: 'boolean' }
        }
      },
      created_at: { type: 'date' },
      updated_at: { type: 'date' }
    }
  }
};

export const aggregationsMapping = {
  settings: {
    number_of_shards: 1,
    number_of_replicas: 1
  },
  mappings: {
    properties: {
      id: { type: 'keyword' },
      type: { type: 'keyword' },
      date: { type: 'date' },
      brand: { type: 'keyword' },
      category: { type: 'keyword' },
      platform: { type: 'keyword' },
      metrics: {
        type: 'object',
        properties: {
          total_listings: { type: 'integer' },
          new_listings: { type: 'integer' },
          sold_listings: { type: 'integer' },
          average_price: { type: 'float' },
          median_price: { type: 'float' },
          min_price: { type: 'float' },
          max_price: { type: 'float' },
          total_views: { type: 'integer' },
          total_clicks: { type: 'integer' },
          conversion_rate: { type: 'float' }
        }
      },
      created_at: { type: 'date' }
    }
  }
};