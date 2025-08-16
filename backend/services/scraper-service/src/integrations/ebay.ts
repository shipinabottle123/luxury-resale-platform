import axios, { AxiosInstance } from 'axios';
import { logger } from '../utils/logger';
import crypto from 'crypto';

// eBay API Configuration
const EBAY_API_BASE_URL = process.env.EBAY_PRODUCTION === 'true' 
  ? 'https://api.ebay.com' 
  : 'https://api.sandbox.ebay.com';

const EBAY_AUTH_URL = process.env.EBAY_PRODUCTION === 'true'
  ? 'https://api.ebay.com/identity/v1/oauth2/token'
  : 'https://api.sandbox.ebay.com/identity/v1/oauth2/token';

export interface EbayConfig {
  clientId: string;
  clientSecret: string;
  ruName?: string; // Redirect URL Name for OAuth
  scopes?: string[];
}

export interface EbayProduct {
  itemId: string;
  title: string;
  price: {
    value: number;
    currency: string;
  };
  condition: string;
  itemLocation?: {
    country: string;
    postalCode?: string;
  };
  seller: {
    username: string;
    feedbackScore: number;
    feedbackPercentage: number;
  };
  images: string[];
  categoryPath: string;
  brand?: string;
  size?: string;
  color?: string;
  material?: string;
  itemWebUrl: string;
  shippingOptions?: Array<{
    shippingCost: {
      value: number;
      currency: string;
    };
    shippingServiceCode: string;
    type: string;
  }>;
  itemEndDate?: string;
  bidCount?: number;
  currentBidPrice?: {
    value: number;
    currency: string;
  };
}

export interface SearchParams {
  query: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  condition?: string[];
  brand?: string[];
  size?: string[];
  color?: string[];
  sortBy?: 'price_asc' | 'price_desc' | 'ending_soonest' | 'newly_listed';
  limit?: number;
  offset?: number;
}

export interface InternalProduct {
  id: string;
  platform: 'ebay' | 'stockx' | 'vestiaire' | 'realreal' | 'fashionphile' | 'rebag' | 'poshmark' | 'thredub' | 'whatgoesaround';
  externalId: string;
  title: string;
  brand?: string;
  description?: string;
  price: number;
  currency: string;
  originalPrice?: number;
  discount?: number;
  condition: 'new' | 'excellent' | 'very_good' | 'good' | 'fair' | 'poor';
  size?: string;
  color?: string;
  material?: string;
  category: string[];
  images: string[];
  url: string;
  seller: {
    name: string;
    rating: number;
    reviewCount: number;
  };
  shipping?: {
    price: number;
    estimatedDays?: number;
  };
  metadata?: {
    listingType?: 'auction' | 'fixed_price';
    endDate?: Date;
    bidCount?: number;
    watchers?: number;
    authenticated?: boolean;
    lastSale?: number;
    lowestAsk?: number;
    highestBid?: number;
    salesLast72Hours?: number;
  };
  scrapedAt: Date;
  lastUpdated: Date;
}

/**
 * eBay API Integration Client
 * Handles OAuth authentication and API interactions with eBay
 */
export class EbayClient {
  private config: EbayConfig;
  private client: AxiosInstance;
  private accessToken?: string;
  private tokenExpiry?: Date;
  private refreshToken?: string;

  constructor(config: EbayConfig) {
    this.config = {
      ...config,
      scopes: config.scopes || [
        'https://api.ebay.com/oauth/api_scope',
        'https://api.ebay.com/oauth/api_scope/buy.browse',
        'https://api.ebay.com/oauth/api_scope/buy.marketplace.insights'
      ]
    };

    this.client = axios.create({
      baseURL: EBAY_API_BASE_URL,
      timeout: 10000,
      headers: {
        'Content-Type': 'application/json',
        'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US'
      }
    });

    // Add request interceptor for authentication
    this.client.interceptors.request.use(
      async (config) => {
        await this.ensureAuthenticated();
        if (this.accessToken) {
          config.headers.Authorization = `Bearer ${this.accessToken}`;
        }
        return config;
      },
      (error) => {
        return Promise.reject(error);
      }
    );

    // Add response interceptor for error handling
    this.client.interceptors.response.use(
      (response) => response,
      async (error) => {
        if (error.response?.status === 401) {
          // Token expired, refresh and retry
          await this.refreshAccessToken();
          error.config.headers.Authorization = `Bearer ${this.accessToken}`;
          return this.client.request(error.config);
        }
        return Promise.reject(error);
      }
    );
  }

  /**
   * Get OAuth access token using client credentials
   */
  private async getAccessToken(): Promise<void> {
    try {
      const credentials = Buffer.from(
        `${this.config.clientId}:${this.config.clientSecret}`
      ).toString('base64');

      const response = await axios.post(
        EBAY_AUTH_URL,
        'grant_type=client_credentials&scope=' + encodeURIComponent(this.config.scopes!.join(' ')),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': `Basic ${credentials}`
          }
        }
      );

      this.accessToken = response.data.access_token;
      const expiresIn = response.data.expires_in || 7200; // Default 2 hours
      this.tokenExpiry = new Date(Date.now() + expiresIn * 1000);

      logger.info('eBay access token obtained successfully');
    } catch (error: any) {
      logger.error('Failed to get eBay access token:', error.response?.data || error.message);
      throw new Error('eBay authentication failed');
    }
  }

  /**
   * Refresh the access token if needed
   */
  private async refreshAccessToken(): Promise<void> {
    if (this.refreshToken) {
      try {
        const credentials = Buffer.from(
          `${this.config.clientId}:${this.config.clientSecret}`
        ).toString('base64');

        const response = await axios.post(
          EBAY_AUTH_URL,
          `grant_type=refresh_token&refresh_token=${this.refreshToken}`,
          {
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              'Authorization': `Basic ${credentials}`
            }
          }
        );

        this.accessToken = response.data.access_token;
        const expiresIn = response.data.expires_in || 7200;
        this.tokenExpiry = new Date(Date.now() + expiresIn * 1000);

        logger.info('eBay access token refreshed successfully');
      } catch (error) {
        logger.error('Failed to refresh token, getting new token');
        await this.getAccessToken();
      }
    } else {
      await this.getAccessToken();
    }
  }

  /**
   * Ensure we have a valid access token
   */
  private async ensureAuthenticated(): Promise<void> {
    if (!this.accessToken || !this.tokenExpiry || this.tokenExpiry <= new Date()) {
      await this.getAccessToken();
    }
  }

  /**
   * Search for products using eBay Browse API
   */
  async search(params: SearchParams): Promise<InternalProduct[]> {
    try {
      const queryParams = new URLSearchParams();
      
      // Build search query
      queryParams.append('q', params.query);
      
      if (params.category) {
        queryParams.append('category_ids', params.category);
      }
      
      // Price filter
      if (params.minPrice || params.maxPrice) {
        const priceFilter = [];
        if (params.minPrice) priceFilter.push(`[${params.minPrice}..`);
        if (params.maxPrice) priceFilter.push(`..${params.maxPrice}]`);
        queryParams.append('filter', `price:${priceFilter.join('')},priceCurrency:USD`);
      }
      
      // Condition filter
      if (params.condition && params.condition.length > 0) {
        queryParams.append('filter', `conditions:{${params.condition.join(',')}}`);
      }
      
      // Brand filter
      if (params.brand && params.brand.length > 0) {
        queryParams.append('aspect_filter', `Brand:${params.brand.join('|')}`);
      }
      
      // Size filter
      if (params.size && params.size.length > 0) {
        queryParams.append('aspect_filter', `Size:${params.size.join('|')}`);
      }
      
      // Color filter
      if (params.color && params.color.length > 0) {
        queryParams.append('aspect_filter', `Color:${params.color.join('|')}`);
      }
      
      // Sorting
      if (params.sortBy) {
        const sortMap = {
          'price_asc': 'price',
          'price_desc': '-price',
          'ending_soonest': 'endingSoonest',
          'newly_listed': 'newlyListed'
        };
        queryParams.append('sort', sortMap[params.sortBy]);
      }
      
      // Pagination
      queryParams.append('limit', String(params.limit || 50));
      if (params.offset) {
        queryParams.append('offset', String(params.offset));
      }

      const response = await this.client.get(`/buy/browse/v1/item_summary/search?${queryParams}`);
      
      // Map eBay products to internal schema
      const products = response.data.itemSummaries || [];
      return products.map((item: any) => this.mapToInternalProduct(item));
      
    } catch (error: any) {
      logger.error('eBay search failed:', error.response?.data || error.message);
      throw new Error(`eBay search failed: ${error.message}`);
    }
  }

  /**
   * Get detailed product information
   */
  async getProduct(itemId: string): Promise<InternalProduct> {
    try {
      const response = await this.client.get(`/buy/browse/v1/item/${itemId}`);
      return this.mapToInternalProduct(response.data, true);
    } catch (error: any) {
      logger.error(`Failed to get eBay product ${itemId}:`, error.response?.data || error.message);
      throw new Error(`Failed to get product: ${error.message}`);
    }
  }

  /**
   * Map eBay product to internal schema
   */
  private mapToInternalProduct(ebayItem: any, detailed: boolean = false): InternalProduct {
    // Parse price
    const price = ebayItem.price || ebayItem.currentBidPrice;
    const priceValue = parseFloat(price?.value || '0');
    const currency = price?.currency || 'USD';
    
    // Parse condition
    const conditionMap: Record<string, InternalProduct['condition']> = {
      'NEW': 'new',
      'LIKE_NEW': 'excellent',
      'VERY_GOOD': 'very_good',
      'GOOD': 'good',
      'ACCEPTABLE': 'fair',
      'FOR_PARTS_OR_NOT_WORKING': 'poor'
    };
    
    const condition = conditionMap[ebayItem.condition] || 'good';
    
    // Extract brand from aspects or title
    let brand = ebayItem.brand;
    if (!brand && ebayItem.aspects) {
      const brandAspect = ebayItem.aspects.find((a: any) => a.name === 'Brand');
      brand = brandAspect?.value;
    }
    
    // Extract size
    let size;
    if (ebayItem.aspects) {
      const sizeAspect = ebayItem.aspects.find((a: any) => a.name === 'Size');
      size = sizeAspect?.value;
    }
    
    // Extract color
    let color;
    if (ebayItem.aspects) {
      const colorAspect = ebayItem.aspects.find((a: any) => a.name === 'Color');
      color = colorAspect?.value;
    }
    
    // Extract material
    let material;
    if (ebayItem.aspects) {
      const materialAspect = ebayItem.aspects.find((a: any) => a.name === 'Material');
      material = materialAspect?.value;
    }
    
    // Parse categories
    const categories = ebayItem.categoryPath?.split('|').filter(Boolean) || [];
    
    // Parse images
    const images = [];
    if (ebayItem.image?.imageUrl) {
      images.push(ebayItem.image.imageUrl);
    }
    if (ebayItem.additionalImages) {
      images.push(...ebayItem.additionalImages.map((img: any) => img.imageUrl));
    }
    
    // Parse seller info
    const seller = {
      name: ebayItem.seller?.username || 'Unknown',
      rating: parseFloat(ebayItem.seller?.feedbackPercentage || '0'),
      reviewCount: parseInt(ebayItem.seller?.feedbackScore || '0')
    };
    
    // Parse shipping
    let shipping;
    if (ebayItem.shippingOptions && ebayItem.shippingOptions.length > 0) {
      const firstOption = ebayItem.shippingOptions[0];
      shipping = {
        price: parseFloat(firstOption.shippingCost?.value || '0'),
        estimatedDays: firstOption.maxEstimatedDeliveryDate ? 
          Math.ceil((new Date(firstOption.maxEstimatedDeliveryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)) : 
          undefined
      };
    }
    
    // Parse metadata
    const metadata: InternalProduct['metadata'] = {
      listingType: ebayItem.buyingOptions?.includes('AUCTION') ? 'auction' : 'fixed_price'
    };
    
    if (ebayItem.itemEndDate) {
      metadata.endDate = new Date(ebayItem.itemEndDate);
    }
    
    if (ebayItem.bidCount) {
      metadata.bidCount = parseInt(ebayItem.bidCount);
    }
    
    return {
      id: `ebay_${ebayItem.itemId}`,
      platform: 'ebay',
      externalId: ebayItem.itemId,
      title: ebayItem.title,
      brand,
      description: detailed ? ebayItem.shortDescription : undefined,
      price: priceValue,
      currency,
      originalPrice: ebayItem.marketingPrice?.originalPrice?.value 
        ? parseFloat(ebayItem.marketingPrice.originalPrice.value) 
        : undefined,
      discount: ebayItem.marketingPrice?.discountPercentage 
        ? parseInt(ebayItem.marketingPrice.discountPercentage) 
        : undefined,
      condition,
      size,
      color,
      material,
      category: categories,
      images,
      url: ebayItem.itemWebUrl,
      seller,
      shipping,
      metadata,
      scrapedAt: new Date(),
      lastUpdated: new Date()
    };
  }

  /**
   * Sync products for a specific search query
   */
  async syncProducts(searchQuery: string, options: Partial<SearchParams> = {}): Promise<{
    total: number;
    synced: number;
    failed: number;
    products: InternalProduct[];
  }> {
    const results = {
      total: 0,
      synced: 0,
      failed: 0,
      products: [] as InternalProduct[]
    };

    try {
      // Search with pagination
      let offset = 0;
      const limit = 50;
      let hasMore = true;

      while (hasMore && offset < 1000) { // eBay limits to 10,000 results
        const searchParams: SearchParams = {
          query: searchQuery,
          ...options,
          limit,
          offset
        };

        const products = await this.search(searchParams);
        
        if (products.length === 0) {
          hasMore = false;
        } else {
          results.total += products.length;
          results.products.push(...products);
          results.synced += products.length;
          offset += limit;
          
          // Rate limiting - 5 requests per second for Browse API
          await new Promise(resolve => setTimeout(resolve, 200));
        }
        
        logger.info(`eBay sync progress: ${results.synced} products synced`);
      }

      logger.info(`eBay sync completed: ${results.synced} products synced successfully`);
    } catch (error: any) {
      logger.error('eBay sync failed:', error);
      results.failed = results.total - results.synced;
    }

    return results;
  }

  /**
   * Validate eBay API credentials
   */
  async validateCredentials(): Promise<boolean> {
    try {
      await this.getAccessToken();
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get eBay categories for filtering
   */
  async getCategories(parentId?: string): Promise<Array<{ id: string; name: string; level: number }>> {
    try {
      const endpoint = parentId 
        ? `/commerce/taxonomy/v1/category_tree/0/get_category_subtree?category_id=${parentId}`
        : '/commerce/taxonomy/v1/category_tree/0';
      
      const response = await this.client.get(endpoint);
      
      if (parentId) {
        return response.data.categorySubtreeNode.childCategoryTreeNodes.map((cat: any) => ({
          id: cat.category.categoryId,
          name: cat.category.categoryName,
          level: cat.categoryTreeNodeLevel
        }));
      } else {
        return response.data.rootCategoryNode.childCategoryTreeNodes
          .filter((cat: any) => cat.category.categoryName.includes('Fashion') || cat.category.categoryName.includes('Clothing'))
          .map((cat: any) => ({
            id: cat.category.categoryId,
            name: cat.category.categoryName,
            level: cat.categoryTreeNodeLevel
          }));
      }
    } catch (error: any) {
      logger.error('Failed to get eBay categories:', error.response?.data || error.message);
      return [];
    }
  }
}

// Export singleton instance
let ebayClient: EbayClient | null = null;

export function getEbayClient(): EbayClient {
  if (!ebayClient) {
    if (!process.env.EBAY_CLIENT_ID || !process.env.EBAY_CLIENT_SECRET) {
      throw new Error('eBay API credentials not configured');
    }
    
    ebayClient = new EbayClient({
      clientId: process.env.EBAY_CLIENT_ID,
      clientSecret: process.env.EBAY_CLIENT_SECRET,
      ruName: process.env.EBAY_RU_NAME
    });
  }
  
  return ebayClient;
}