import { apiClient } from './client';

export interface SearchFilters {
  query?: string;
  brands?: string[];
  categories?: string[];
  minPrice?: number;
  maxPrice?: number;
  conditions?: string[];
  sizes?: string[];
  colors?: string[];
  platforms?: string[];
  sortBy?: 'price_asc' | 'price_desc' | 'newest' | 'relevance';
}

export interface Product {
  id: string;
  platform: string;
  title: string;
  brand?: string;
  description?: string;
  price: number;
  currency: string;
  originalPrice?: number;
  discount?: number;
  condition: string;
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
    listingType?: string;
    endDate?: string;
    bidCount?: number;
    watchers?: number;
  };
  scrapedAt: string;
  lastUpdated: string;
  isFavorite?: boolean;
}

export interface SearchResponse {
  products: Product[];
  total: number;
  page: number;
  pageSize: number;
  facets: {
    brands: Array<{ name: string; count: number }>;
    categories: Array<{ name: string; count: number }>;
    conditions: Array<{ name: string; count: number }>;
    sizes: Array<{ name: string; count: number }>;
    colors: Array<{ name: string; count: number }>;
    platforms: Array<{ name: string; count: number }>;
    priceRanges: Array<{ min: number; max: number; count: number }>;
  };
}

export interface SavedSearch {
  id: string;
  name: string;
  filters: SearchFilters;
  alertsEnabled: boolean;
  createdAt: string;
  lastChecked: string;
  newItemsCount?: number;
}

class SearchService {
  async search(filters: SearchFilters, page: number = 1, pageSize: number = 24): Promise<SearchResponse> {
    const params = new URLSearchParams();
    
    if (filters.query) params.append('q', filters.query);
    if (filters.brands?.length) params.append('brands', filters.brands.join(','));
    if (filters.categories?.length) params.append('categories', filters.categories.join(','));
    if (filters.minPrice) params.append('minPrice', filters.minPrice.toString());
    if (filters.maxPrice) params.append('maxPrice', filters.maxPrice.toString());
    if (filters.conditions?.length) params.append('conditions', filters.conditions.join(','));
    if (filters.sizes?.length) params.append('sizes', filters.sizes.join(','));
    if (filters.colors?.length) params.append('colors', filters.colors.join(','));
    if (filters.platforms?.length) params.append('platforms', filters.platforms.join(','));
    if (filters.sortBy) params.append('sort', filters.sortBy);
    
    params.append('page', page.toString());
    params.append('pageSize', pageSize.toString());

    const { data } = await apiClient.get<SearchResponse>(`/search?${params}`);
    return data;
  }

  async getProduct(productId: string): Promise<Product> {
    const { data } = await apiClient.get<Product>(`/products/${productId}`);
    return data;
  }

  async getSimilarProducts(productId: string, limit: number = 8): Promise<Product[]> {
    const { data } = await apiClient.get<Product[]>(`/products/${productId}/similar?limit=${limit}`);
    return data;
  }

  async autocomplete(query: string): Promise<string[]> {
    const { data } = await apiClient.get<string[]>(`/search/autocomplete?q=${encodeURIComponent(query)}`);
    return data;
  }

  async getTrending(limit: number = 12): Promise<Product[]> {
    const { data } = await apiClient.get<Product[]>(`/search/trending?limit=${limit}`);
    return data;
  }

  async getRecentlyViewed(): Promise<Product[]> {
    const { data } = await apiClient.get<Product[]>('/products/recently-viewed');
    return data;
  }

  async getFavorites(): Promise<Product[]> {
    const { data } = await apiClient.get<Product[]>('/favorites');
    return data;
  }

  async toggleFavorite(productId: string): Promise<{ isFavorite: boolean }> {
    const { data } = await apiClient.post<{ isFavorite: boolean }>(`/favorites/${productId}/toggle`);
    return data;
  }

  async getSavedSearches(): Promise<SavedSearch[]> {
    const { data } = await apiClient.get<SavedSearch[]>('/saved-searches');
    return data;
  }

  async saveSearch(name: string, filters: SearchFilters, alertsEnabled: boolean = false): Promise<SavedSearch> {
    const { data } = await apiClient.post<SavedSearch>('/saved-searches', {
      name,
      filters,
      alertsEnabled,
    });
    return data;
  }

  async deleteSavedSearch(searchId: string): Promise<void> {
    await apiClient.delete(`/saved-searches/${searchId}`);
  }

  async updateSavedSearch(searchId: string, updates: Partial<SavedSearch>): Promise<SavedSearch> {
    const { data } = await apiClient.patch<SavedSearch>(`/saved-searches/${searchId}`, updates);
    return data;
  }

  async getPriceHistory(productId: string): Promise<Array<{ date: string; price: number }>> {
    const { data } = await apiClient.get<Array<{ date: string; price: number }>>(`/products/${productId}/price-history`);
    return data;
  }

  async trackProduct(productId: string, targetPrice?: number): Promise<void> {
    await apiClient.post(`/products/${productId}/track`, { targetPrice });
  }

  async untrackProduct(productId: string): Promise<void> {
    await apiClient.delete(`/products/${productId}/track`);
  }
}

export const searchService = new SearchService();