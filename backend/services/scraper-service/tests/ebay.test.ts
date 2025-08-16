import { EbayClient, SearchParams, InternalProduct } from '../src/integrations/ebay';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

describe('eBay Integration Tests', () => {
  let ebayClient: EbayClient;
  
  beforeAll(() => {
    // Skip tests if credentials not configured
    if (!process.env.EBAY_CLIENT_ID || !process.env.EBAY_CLIENT_SECRET) {
      console.warn('eBay credentials not configured, skipping tests');
      return;
    }
    
    ebayClient = new EbayClient({
      clientId: process.env.EBAY_CLIENT_ID!,
      clientSecret: process.env.EBAY_CLIENT_SECRET!
    });
  });

  describe('Authentication', () => {
    it('should validate credentials successfully', async () => {
      if (!ebayClient) return;
      
      const isValid = await ebayClient.validateCredentials();
      expect(isValid).toBe(true);
    }, 10000);
  });

  describe('Product Search', () => {
    it('should search for luxury handbags', async () => {
      if (!ebayClient) return;
      
      const searchParams: SearchParams = {
        query: 'Chanel handbag',
        category: '169291', // Women's Bags & Handbags
        minPrice: 500,
        maxPrice: 10000,
        limit: 10
      };
      
      const products = await ebayClient.search(searchParams);
      
      expect(products).toBeDefined();
      expect(Array.isArray(products)).toBe(true);
      expect(products.length).toBeGreaterThan(0);
      
      // Validate product structure
      if (products.length > 0) {
        const product = products[0];
        expect(product.id).toBeDefined();
        expect(product.platform).toBe('ebay');
        expect(product.title).toBeDefined();
        expect(product.price).toBeGreaterThan(0);
        expect(product.currency).toBeDefined();
        expect(product.url).toContain('ebay.com');
        expect(product.images).toBeDefined();
        expect(Array.isArray(product.images)).toBe(true);
      }
    }, 15000);

    it('should search with brand filter', async () => {
      if (!ebayClient) return;
      
      const searchParams: SearchParams = {
        query: 'luxury watch',
        brand: ['Rolex', 'Omega'],
        minPrice: 1000,
        limit: 5
      };
      
      const products = await ebayClient.search(searchParams);
      
      expect(products).toBeDefined();
      expect(Array.isArray(products)).toBe(true);
    }, 15000);

    it('should handle sorting options', async () => {
      if (!ebayClient) return;
      
      const searchParams: SearchParams = {
        query: 'designer shoes',
        sortBy: 'price_asc',
        limit: 10
      };
      
      const products = await ebayClient.search(searchParams);
      
      expect(products).toBeDefined();
      
      // Check if products are sorted by price ascending
      if (products.length > 1) {
        for (let i = 1; i < products.length; i++) {
          expect(products[i].price).toBeGreaterThanOrEqual(products[i - 1].price);
        }
      }
    }, 15000);
  });

  describe('Product Details', () => {
    it('should fetch detailed product information', async () => {
      if (!ebayClient) return;
      
      // First search for a product
      const searchParams: SearchParams = {
        query: 'Louis Vuitton',
        limit: 1
      };
      
      const products = await ebayClient.search(searchParams);
      
      if (products.length > 0) {
        const itemId = products[0].externalId;
        const detailedProduct = await ebayClient.getProduct(itemId);
        
        expect(detailedProduct).toBeDefined();
        expect(detailedProduct.externalId).toBe(itemId);
        expect(detailedProduct.description).toBeDefined();
      }
    }, 20000);
  });

  describe('Categories', () => {
    it('should fetch fashion categories', async () => {
      if (!ebayClient) return;
      
      const categories = await ebayClient.getCategories();
      
      expect(categories).toBeDefined();
      expect(Array.isArray(categories)).toBe(true);
      expect(categories.length).toBeGreaterThan(0);
      
      // Check category structure
      if (categories.length > 0) {
        const category = categories[0];
        expect(category.id).toBeDefined();
        expect(category.name).toBeDefined();
        expect(category.level).toBeDefined();
      }
    }, 10000);
  });

  describe('Product Sync', () => {
    it('should sync products for a search query', async () => {
      if (!ebayClient) return;
      
      const result = await ebayClient.syncProducts('Gucci belt', {
        limit: 20,
        minPrice: 100,
        maxPrice: 1000
      });
      
      expect(result).toBeDefined();
      expect(result.total).toBeGreaterThan(0);
      expect(result.synced).toBe(result.total);
      expect(result.failed).toBe(0);
      expect(result.products.length).toBe(result.synced);
    }, 30000);
  });

  describe('Data Mapping', () => {
    it('should correctly map eBay product to internal schema', async () => {
      if (!ebayClient) return;
      
      const searchParams: SearchParams = {
        query: 'Prada bag',
        limit: 1
      };
      
      const products = await ebayClient.search(searchParams);
      
      if (products.length > 0) {
        const product = products[0];
        
        // Validate internal product schema
        expect(product.id).toMatch(/^ebay_/);
        expect(product.platform).toBe('ebay');
        expect(product.externalId).toBeDefined();
        expect(product.title).toBeDefined();
        expect(product.price).toBeGreaterThan(0);
        expect(product.currency).toBeDefined();
        expect(['new', 'excellent', 'very_good', 'good', 'fair', 'poor']).toContain(product.condition);
        expect(product.category).toBeDefined();
        expect(Array.isArray(product.category)).toBe(true);
        expect(product.images).toBeDefined();
        expect(Array.isArray(product.images)).toBe(true);
        expect(product.url).toContain('ebay.com');
        expect(product.seller).toBeDefined();
        expect(product.seller.name).toBeDefined();
        expect(product.seller.rating).toBeGreaterThanOrEqual(0);
        expect(product.seller.reviewCount).toBeGreaterThanOrEqual(0);
        expect(product.scrapedAt).toBeInstanceOf(Date);
        expect(product.lastUpdated).toBeInstanceOf(Date);
      }
    }, 15000);
  });
});