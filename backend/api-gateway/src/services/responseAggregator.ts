import axios, { AxiosRequestConfig } from 'axios';
import { serviceRegistry } from './serviceRegistry';
import { logger } from '../utils/logger';

interface AggregationRequest {
  service: string;
  endpoint: string;
  method?: string;
  data?: any;
  headers?: Record<string, string>;
  timeout?: number;
}

interface AggregationResult {
  service: string;
  success: boolean;
  data?: any;
  error?: string;
  duration: number;
}

export class ResponseAggregator {
  private defaultTimeout = 5000;

  /**
   * Execute multiple service requests in parallel
   */
  async aggregate(
    requests: AggregationRequest[],
    correlationId: string
  ): Promise<Record<string, AggregationResult>> {
    const results: Record<string, AggregationResult> = {};
    
    const promises = requests.map(async (req) => {
      const startTime = Date.now();
      
      try {
        const data = await this.fetchFromService(
          req.service,
          req.endpoint,
          {
            method: req.method || 'GET',
            data: req.data,
            headers: {
              ...req.headers,
              'x-correlation-id': correlationId,
            },
            timeout: req.timeout || this.defaultTimeout,
          }
        );
        
        results[req.service] = {
          service: req.service,
          success: true,
          data,
          duration: Date.now() - startTime,
        };
      } catch (error) {
        results[req.service] = {
          service: req.service,
          success: false,
          error: error.message,
          duration: Date.now() - startTime,
        };
      }
    });
    
    await Promise.allSettled(promises);
    return results;
  }

  /**
   * Fetch data from a specific service
   */
  private async fetchFromService(
    serviceName: string,
    endpoint: string,
    config: AxiosRequestConfig = {}
  ): Promise<any> {
    const service = serviceRegistry.getHealthyService(serviceName);
    
    if (!service) {
      throw new Error(`Service ${serviceName} is not available`);
    }
    
    const url = `${service.url}${endpoint}`;
    
    try {
      const response = await axios({
        ...config,
        url,
        timeout: config.timeout || service.timeout,
      });
      
      return response.data;
    } catch (error) {
      logger.error(`Failed to fetch from ${serviceName}:`, {
        endpoint,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Get complete listing details with aggregated data
   */
  async getListingDetails(
    listingId: string,
    userId?: string,
    correlationId?: string
  ): Promise<any> {
    const requests: AggregationRequest[] = [
      {
        service: 'search',
        endpoint: `/api/v1/listings/${listingId}`,
      },
      {
        service: 'search',
        endpoint: `/api/v1/listings/${listingId}/similar`,
      },
    ];
    
    if (userId) {
      requests.push({
        service: 'auth',
        endpoint: `/api/v1/users/${userId}/favorites/${listingId}`,
      });
      
      requests.push({
        service: 'auth',
        endpoint: `/api/v1/users/${userId}/viewed`,
        method: 'POST',
        data: { listingId },
      });
    }
    
    const results = await this.aggregate(requests, correlationId || '');
    
    // Combine results
    const listing = results.search?.data || {};
    
    return {
      ...listing,
      similar: results.search?.data || [],
      isFavorited: results.auth?.data?.isFavorited || false,
      viewRecorded: results.auth?.success || false,
    };
  }

  /**
   * Get user dashboard data
   */
  async getUserDashboard(
    userId: string,
    correlationId?: string
  ): Promise<any> {
    const requests: AggregationRequest[] = [
      {
        service: 'auth',
        endpoint: `/api/v1/users/${userId}/profile`,
      },
      {
        service: 'auth',
        endpoint: `/api/v1/users/${userId}/favorites`,
      },
      {
        service: 'auth',
        endpoint: `/api/v1/users/${userId}/alerts`,
      },
      {
        service: 'search',
        endpoint: `/api/v1/search/history/${userId}`,
      },
      {
        service: 'search',
        endpoint: `/api/v1/listings/recommended/${userId}`,
      },
      {
        service: 'notification',
        endpoint: `/api/v1/notifications/unread/${userId}`,
      },
    ];
    
    const results = await this.aggregate(requests, correlationId || '');
    
    return {
      profile: results.auth?.data || {},
      favorites: results.auth?.data || [],
      alerts: results.auth?.data || [],
      searchHistory: results.search?.data || [],
      recommendations: results.search?.data || [],
      unreadNotifications: results.notification?.data?.count || 0,
    };
  }

  /**
   * Search with enhanced results
   */
  async enhancedSearch(
    query: any,
    userId?: string,
    correlationId?: string
  ): Promise<any> {
    // Primary search request
    const searchResult = await this.fetchFromService(
      'search',
      '/api/v1/search',
      {
        method: 'POST',
        data: query,
        headers: {
          'x-correlation-id': correlationId,
        },
      }
    );
    
    // Get additional data in parallel
    const additionalRequests: AggregationRequest[] = [
      {
        service: 'search',
        endpoint: '/api/v1/brands/trending',
      },
      {
        service: 'search',
        endpoint: '/api/v1/search/suggestions',
        method: 'POST',
        data: { query: query.text },
      },
    ];
    
    if (userId) {
      additionalRequests.push({
        service: 'auth',
        endpoint: `/api/v1/users/${userId}/search-history`,
        method: 'POST',
        data: { query: query.text },
      });
    }
    
    const additional = await this.aggregate(
      additionalRequests,
      correlationId || ''
    );
    
    return {
      ...searchResult,
      trendingBrands: additional.search?.data || [],
      suggestions: additional.search?.data || [],
      historyRecorded: additional.auth?.success || false,
    };
  }

  /**
   * Handle checkout process with multiple services
   */
  async processCheckout(
    checkoutData: any,
    userId: string,
    correlationId?: string
  ): Promise<any> {
    // Validate all items are available
    const availabilityChecks = checkoutData.items.map((item: any) => ({
      service: 'search',
      endpoint: `/api/v1/listings/${item.listingId}/availability`,
    }));
    
    const availability = await this.aggregate(
      availabilityChecks,
      correlationId || ''
    );
    
    const unavailable = Object.values(availability).filter(
      (result) => !result.data?.available
    );
    
    if (unavailable.length > 0) {
      throw new Error('Some items are no longer available');
    }
    
    // Process payment and create order
    const orderRequests: AggregationRequest[] = [
      {
        service: 'payment',
        endpoint: '/api/v1/payments/process',
        method: 'POST',
        data: checkoutData.payment,
        timeout: 30000,
      },
      {
        service: 'notification',
        endpoint: '/api/v1/notifications/send',
        method: 'POST',
        data: {
          userId,
          type: 'order_confirmation',
          data: checkoutData,
        },
      },
    ];
    
    const orderResults = await this.aggregate(
      orderRequests,
      correlationId || ''
    );
    
    if (!orderResults.payment?.success) {
      throw new Error('Payment processing failed');
    }
    
    return {
      orderId: orderResults.payment.data.orderId,
      paymentId: orderResults.payment.data.paymentId,
      notificationSent: orderResults.notification?.success || false,
    };
  }
}

export const responseAggregator = new ResponseAggregator();