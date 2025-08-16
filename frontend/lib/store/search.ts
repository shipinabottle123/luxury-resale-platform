import { create } from 'zustand';
import { searchService, SearchFilters, Product, SearchResponse } from '@/lib/api/search';

interface SearchState {
  // State
  filters: SearchFilters;
  products: Product[];
  total: number;
  page: number;
  pageSize: number;
  facets: SearchResponse['facets'] | null;
  isLoading: boolean;
  error: string | null;
  recentSearches: string[];
  
  // Actions
  setFilters: (filters: Partial<SearchFilters>) => void;
  resetFilters: () => void;
  search: (page?: number) => Promise<void>;
  loadMore: () => Promise<void>;
  toggleFavorite: (productId: string) => Promise<void>;
  addRecentSearch: (query: string) => void;
  clearRecentSearches: () => void;
}

const defaultFilters: SearchFilters = {
  query: '',
  brands: [],
  categories: [],
  minPrice: undefined,
  maxPrice: undefined,
  conditions: [],
  sizes: [],
  colors: [],
  platforms: [],
  sortBy: 'relevance',
};

export const useSearchStore = create<SearchState>((set, get) => ({
  // Initial state
  filters: defaultFilters,
  products: [],
  total: 0,
  page: 1,
  pageSize: 24,
  facets: null,
  isLoading: false,
  error: null,
  recentSearches: [],

  // Actions
  setFilters: (newFilters) => {
    set((state) => ({
      filters: { ...state.filters, ...newFilters },
      page: 1, // Reset to first page when filters change
    }));
  },

  resetFilters: () => {
    set({
      filters: defaultFilters,
      page: 1,
      products: [],
      facets: null,
    });
  },

  search: async (page = 1) => {
    const { filters, pageSize } = get();
    
    set({ isLoading: true, error: null, page });

    try {
      const response = await searchService.search(filters, page, pageSize);
      
      set({
        products: page === 1 ? response.products : [...get().products, ...response.products],
        total: response.total,
        facets: response.facets,
        isLoading: false,
      });

      // Add to recent searches if it's a new query
      if (filters.query && page === 1) {
        get().addRecentSearch(filters.query);
      }
    } catch (error: any) {
      set({
        isLoading: false,
        error: error.response?.data?.message || 'Search failed',
      });
    }
  },

  loadMore: async () => {
    const { page, isLoading } = get();
    if (!isLoading) {
      await get().search(page + 1);
    }
  },

  toggleFavorite: async (productId) => {
    try {
      const { isFavorite } = await searchService.toggleFavorite(productId);
      
      set((state) => ({
        products: state.products.map((product) =>
          product.id === productId ? { ...product, isFavorite } : product
        ),
      }));
    } catch (error: any) {
      console.error('Failed to toggle favorite:', error);
    }
  },

  addRecentSearch: (query) => {
    set((state) => {
      const searches = [query, ...state.recentSearches.filter((s) => s !== query)].slice(0, 10);
      
      // Save to localStorage
      if (typeof window !== 'undefined') {
        localStorage.setItem('recentSearches', JSON.stringify(searches));
      }
      
      return { recentSearches: searches };
    });
  },

  clearRecentSearches: () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('recentSearches');
    }
    set({ recentSearches: [] });
  },
}));

// Load recent searches from localStorage on initialization
if (typeof window !== 'undefined') {
  const saved = localStorage.getItem('recentSearches');
  if (saved) {
    try {
      const searches = JSON.parse(saved);
      useSearchStore.setState({ recentSearches: searches });
    } catch {
      // Ignore parse errors
    }
  }
}