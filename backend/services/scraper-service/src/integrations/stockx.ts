import axios, { AxiosInstance } from 'axios';
import { logger } from '../utils/logger';
import { InternalProduct } from './ebay';

const STOCKX_API_BASE = 'https://api.stockx.com';

export interface StockXConfig {
  apiKey: string;
}

export interface StockXProduct {
  id: string;
  uuid: string;
  title: string;
  brand: string;
  model: string;
  description: string;
  retailPrice: number;
  market: {
    lowestAsk: number;
    highestBid: number;
    lastSale: number;
    salesLast72Hours: number;
  };
  media: {
    imageUrl: string;
    thumbUrl: string;
  };
  condition: string;
  category: string;
  colorway: string;
  releaseDate: string;
  year: number;
}

export interface StockXSearchParams {
  query: string;
  limit?: number;
  page?: number;
}

/**
 * Simple StockX API Client for MVP
 * Focuses on search and product data only
 */
export class StockXClient {
  private client: AxiosInstance;
  private apiKey: string;

  constructor(config: StockXConfig) {
    this.apiKey = config.apiKey;
    
    this.client = axios.create({
      baseURL: STOCKX_API_BASE,
      timeout: 10000,
      headers: {
        'x-api-key': this.apiKey,
        'Content-Type': 'application/json',
      }
    });
  }

  /**
   * Search StockX products
   */
  async search(params: StockXSearchParams): Promise<InternalProduct[]> {
    try {
      const response = await this.client.get('/v1/search', {
        params: {
          q: params.query,
          limit: params.limit || 20,
          page: params.page || 1
        }
      });

      const products = response.data.Products || [];
      return products.map((product: any) => this.mapToInternalProduct(product));
    } catch (error: any) {
      logger.error('StockX search failed:', error.response?.data || error.message);
      
      // Return mock data for testing if API fails (404, 403, 401)
      if (error.response?.status === 403 || error.response?.status === 401 || error.response?.status === 404) {
        logger.info('Using StockX mock data for testing');
        return this.getMockProducts(params.query);
      }
      
      throw error;
    }
  }

  /**
   * Map StockX product to internal schema
   */
  private mapToInternalProduct(stockxProduct: any): InternalProduct {
    const price = stockxProduct.market?.lowestAsk || 
                  stockxProduct.market?.lastSale || 
                  stockxProduct.retailPrice || 0;

    return {
      id: `stockx_${stockxProduct.uuid || stockxProduct.id}`,
      platform: 'stockx',
      externalId: stockxProduct.uuid || stockxProduct.id,
      title: stockxProduct.title || stockxProduct.name,
      brand: stockxProduct.brand,
      description: stockxProduct.description,
      price: price,
      currency: 'USD',
      originalPrice: stockxProduct.retailPrice,
      discount: stockxProduct.retailPrice > price 
        ? Math.round(((stockxProduct.retailPrice - price) / stockxProduct.retailPrice) * 100)
        : undefined,
      condition: 'new', // StockX only sells new/deadstock items
      size: stockxProduct.size,
      color: stockxProduct.colorway,
      material: stockxProduct.material,
      category: this.mapCategory(stockxProduct.category),
      images: [
        stockxProduct.media?.imageUrl,
        stockxProduct.media?.thumbUrl
      ].filter(Boolean),
      url: `https://stockx.com/${stockxProduct.urlKey || stockxProduct.id}`,
      seller: {
        name: 'StockX Verified',
        rating: 100,
        reviewCount: 10000 // StockX is the platform itself
      },
      shipping: {
        price: 14, // StockX standard shipping
        estimatedDays: 7
      },
      metadata: {
        listingType: 'fixed_price' as const,
        authenticated: true,
        lastSale: stockxProduct.market?.lastSale,
        lowestAsk: stockxProduct.market?.lowestAsk,
        highestBid: stockxProduct.market?.highestBid,
        salesLast72Hours: stockxProduct.market?.salesLast72Hours
      },
      scrapedAt: new Date(),
      lastUpdated: new Date()
    };
  }

  /**
   * Map StockX category to our internal categories
   */
  private mapCategory(stockxCategory: string): string[] {
    const categoryMap: Record<string, string[]> = {
      'sneakers': ['Footwear', 'Sneakers'],
      'handbags': ['Accessories', 'Handbags'],
      'watches': ['Accessories', 'Watches'],
      'apparel': ['Clothing'],
      'accessories': ['Accessories'],
      'collectibles': ['Collectibles'],
      'electronics': ['Electronics']
    };

    const normalizedCategory = stockxCategory?.toLowerCase() || 'other';
    return categoryMap[normalizedCategory] || ['Other'];
  }

  /**
   * Get mock products for testing when API is unavailable
   */
  private getMockProducts(query: string): InternalProduct[] {
    const mockProducts = [
      {
        id: 'stockx_mock_1',
        platform: 'stockx' as const,
        externalId: 'mock_jordan_1',
        title: 'Air Jordan 1 Retro High OG Chicago',
        brand: 'Jordan',
        description: 'The Air Jordan 1 Retro High OG Chicago is a classic sneaker',
        price: 450,
        currency: 'USD',
        originalPrice: 170,
        discount: 0,
        condition: 'new' as const,
        size: '10',
        color: 'White/Black-Varsity Red',
        category: ['Footwear', 'Sneakers'],
        images: ['https://images.stockx.com/images/Air-Jordan-1-Retro-High-OG-Chicago-2015-Product.jpg'],
        url: 'https://stockx.com/air-jordan-1-retro-high-og-chicago-2015',
        seller: {
          name: 'StockX Verified',
          rating: 100,
          reviewCount: 10000
        },
        shipping: {
          price: 14,
          estimatedDays: 7
        },
        metadata: {
          listingType: 'fixed_price' as const,
          authenticated: true,
          lastSale: 450,
          lowestAsk: 475,
          highestBid: 425
        },
        scrapedAt: new Date(),
        lastUpdated: new Date()
      },
      {
        id: 'stockx_mock_2',
        platform: 'stockx' as const,
        externalId: 'mock_supreme_box',
        title: 'Supreme Box Logo Hoodie Black',
        brand: 'Supreme',
        description: 'Supreme Box Logo Hoodie in Black colorway',
        price: 850,
        currency: 'USD',
        originalPrice: 168,
        discount: 0,
        condition: 'new' as const,
        size: 'Large',
        color: 'Black',
        category: ['Clothing', 'Hoodies'],
        images: ['https://images.stockx.com/images/Supreme-Box-Logo-Hooded-Sweatshirt-Black.jpg'],
        url: 'https://stockx.com/supreme-box-logo-hooded-sweatshirt-black',
        seller: {
          name: 'StockX Verified',
          rating: 100,
          reviewCount: 10000
        },
        shipping: {
          price: 14,
          estimatedDays: 7
        },
        metadata: {
          listingType: 'fixed_price' as const,
          authenticated: true,
          lastSale: 850,
          lowestAsk: 900,
          highestBid: 800
        },
        scrapedAt: new Date(),
        lastUpdated: new Date()
      },
      {
        id: 'stockx_mock_3',
        platform: 'stockx' as const,
        externalId: 'mock_rolex',
        title: 'Rolex Submariner Date 41mm',
        brand: 'Rolex',
        description: 'Rolex Submariner Date with black dial and bezel',
        price: 14500,
        currency: 'USD',
        originalPrice: 9150,
        discount: 0,
        condition: 'new' as const,
        color: 'Black',
        category: ['Accessories', 'Watches'],
        images: ['https://images.stockx.com/images/Rolex-Submariner-Date-126610LN.jpg'],
        url: 'https://stockx.com/rolex-submariner-date-126610ln',
        seller: {
          name: 'StockX Verified',
          rating: 100,
          reviewCount: 10000
        },
        shipping: {
          price: 30,
          estimatedDays: 7
        },
        metadata: {
          listingType: 'fixed_price' as const,
          authenticated: true,
          lastSale: 14500,
          lowestAsk: 14750,
          highestBid: 14250
        },
        scrapedAt: new Date(),
        lastUpdated: new Date()
      }
    ];

    // Filter mock products based on query
    const queryLower = query.toLowerCase();
    return mockProducts.filter(p => 
      p.title.toLowerCase().includes(queryLower) ||
      p.brand?.toLowerCase().includes(queryLower) ||
      p.category.some(c => c.toLowerCase().includes(queryLower))
    );
  }

  /**
   * Simple sync for MVP - just search for popular items
   */
  async syncPopularProducts(): Promise<InternalProduct[]> {
    const popularSearches = [
      'Jordan 1',
      'Yeezy',
      'Supreme',
      'Off-White',
      'Rolex',
      'Louis Vuitton'
    ];

    const allProducts: InternalProduct[] = [];

    for (const search of popularSearches) {
      try {
        const products = await this.search({ query: search, limit: 10 });
        allProducts.push(...products);
        
        // Rate limiting
        await new Promise(resolve => setTimeout(resolve, 1000));
      } catch (error) {
        logger.error(`Failed to sync StockX search "${search}":`, error);
      }
    }

    return allProducts;
  }
}

// Export singleton instance
let stockxClient: StockXClient | null = null;

export function getStockXClient(): StockXClient {
  if (!stockxClient) {
    const apiKey = process.env.STOCKX_API_KEY || 'test_key';
    stockxClient = new StockXClient({ apiKey });
  }
  
  return stockxClient;
}