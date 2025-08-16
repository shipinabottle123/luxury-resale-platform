// Shared TypeScript types for the entire platform

export interface User {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  role: UserRole;
  isVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export enum UserRole {
  USER = 'USER',
  PREMIUM_USER = 'PREMIUM_USER',
  ADMIN = 'ADMIN',
  SUPPORT = 'SUPPORT',
}

export interface Listing {
  id: string;
  title: string;
  description: string;
  brand: string;
  category: string;
  subcategory?: string;
  price: number;
  originalPrice?: number;
  currency: string;
  condition: ListingCondition;
  size?: string;
  color?: string;
  materials?: string[];
  imageUrls: string[];
  platform: Platform;
  platformListingId: string;
  url: string;
  sellerName?: string;
  sellerRating?: number;
  shippingPrice?: number;
  isAuthenticated?: boolean;
  createdAt: Date;
  updatedAt: Date;
  lastScrapedAt: Date;
}

export enum ListingCondition {
  NEW_WITH_TAGS = 'NEW_WITH_TAGS',
  NEW_WITHOUT_TAGS = 'NEW_WITHOUT_TAGS',
  EXCELLENT = 'EXCELLENT',
  VERY_GOOD = 'VERY_GOOD',
  GOOD = 'GOOD',
  FAIR = 'FAIR',
}

export enum Platform {
  VESTIAIRE_COLLECTIVE = 'VESTIAIRE_COLLECTIVE',
  THE_REALREAL = 'THE_REALREAL',
  FASHIONPHILE = 'FASHIONPHILE',
  REBAG = 'REBAG',
  STOCKX = 'STOCKX',
  POSHMARK = 'POSHMARK',
  EBAY = 'EBAY',
  THREDUP = 'THREDUP',
  WHAT_GOES_AROUND = 'WHAT_GOES_AROUND',
}

export interface SearchFilters {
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

export interface SearchResult {
  results: Listing[];
  total: number;
  page: number;
  limit: number;
  facets?: Record<string, any>;
}

export interface PriceHistory {
  listingId: string;
  price: number;
  timestamp: Date;
  platform: Platform;
}

export interface Alert {
  id: string;
  userId: string;
  name: string;
  criteria: SearchFilters;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}