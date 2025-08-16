import supertest from 'supertest';
import { sign } from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';

export interface AuthenticatedUser {
  user: {
    id: string;
    email: string;
    role: string;
  };
  accessToken: string;
  refreshToken: string;
}

export interface RequestOptions {
  token?: string;
  body?: any;
  headers?: Record<string, string>;
  query?: Record<string, any>;
}

export class TestHelpers {
  private static prisma: PrismaClient;

  /**
   * Initialize test helpers with Prisma client
   */
  static initialize(prisma: PrismaClient): void {
    this.prisma = prisma;
  }

  /**
   * Create an authenticated test user
   */
  static async createAuthenticatedUser(
    role: 'USER' | 'ADMIN' = 'USER',
    overrides: any = {}
  ): Promise<AuthenticatedUser> {
    const userId = uuidv4();
    const email = `test-${Date.now()}@test.com`;
    
    const user = await this.prisma.user.create({
      data: {
        id: userId,
        email,
        passwordHash: await bcrypt.hash('Test123!@#', 10),
        role,
        isVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...overrides
      }
    });

    const tokens = this.generateTokens(user.id, user.email, user.role);

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role
      },
      ...tokens
    };
  }

  /**
   * Generate JWT tokens
   */
  static generateTokens(userId: string, email: string, role: string) {
    const accessToken = sign(
      { userId, email, role },
      process.env.JWT_SECRET || 'test-secret',
      { expiresIn: '1h' }
    );

    const refreshToken = sign(
      { userId },
      process.env.JWT_REFRESH_SECRET || 'test-refresh-secret',
      { expiresIn: '7d' }
    );

    return { accessToken, refreshToken };
  }

  /**
   * Make an authenticated request
   */
  static async makeRequest(
    app: any,
    method: string,
    url: string,
    options: RequestOptions = {}
  ): Promise<supertest.Response> {
    const { token, body, headers = {}, query } = options;
    
    let request = supertest(app)[method.toLowerCase()](url);
    
    if (token) {
      request = request.set('Authorization', `Bearer ${token}`);
    }
    
    if (body) {
      request = request.send(body);
    }
    
    if (query) {
      request = request.query(query);
    }
    
    Object.entries(headers).forEach(([key, value]) => {
      request = request.set(key, value);
    });
    
    return request;
  }

  /**
   * Wait for a background job to complete
   */
  static async waitForJob(
    queueName: string,
    timeout = 5000
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Job ${queueName} timeout after ${timeout}ms`));
      }, timeout);
      
      // This would connect to your queue system
      // For testing, we'll simulate it
      setTimeout(() => {
        clearTimeout(timer);
        resolve({ success: true, queueName });
      }, 100);
    });
  }

  /**
   * Clean up database after tests
   */
  static async cleanupDatabase(): Promise<void> {
    if (!this.prisma) {
      console.warn('Prisma client not initialized for cleanup');
      return;
    }

    // Delete in correct order to respect foreign keys
    const tables = [
      'Session',
      'RefreshToken',
      'MfaSettings',
      'Profile',
      'User'
    ];

    for (const table of tables) {
      try {
        await this.prisma.$executeRawUnsafe(`TRUNCATE TABLE "${table}" CASCADE`);
      } catch (error) {
        console.warn(`Could not truncate ${table}:`, error);
      }
    }
  }

  /**
   * Generate mock data
   */
  static generateMockUser(overrides = {}) {
    return {
      id: uuidv4(),
      email: `user-${Date.now()}@test.com`,
      password: 'Test123!@#',
      firstName: 'Test',
      lastName: 'User',
      role: 'USER',
      isVerified: true,
      ...overrides
    };
  }

  static generateMockListing(overrides = {}) {
    return {
      id: uuidv4(),
      title: 'Test Luxury Item',
      description: 'A beautiful luxury item in excellent condition',
      brand: 'gucci',
      category: 'bags',
      subcategory: 'handbags',
      price: {
        amount: Math.floor(Math.random() * 5000) + 500,
        currency: 'USD',
        original: Math.floor(Math.random() * 7000) + 1000
      },
      condition: 'excellent',
      size: 'medium',
      color: 'black',
      materials: ['leather'],
      platform: {
        name: 'test-platform',
        listing_id: uuidv4(),
        url: 'https://test-platform.com/item'
      },
      seller: {
        id: uuidv4(),
        name: 'Test Seller',
        rating: 4.5,
        reviews_count: 100
      },
      images: [
        {
          url: 'https://test.com/image1.jpg',
          thumbnail: 'https://test.com/thumb1.jpg',
          is_primary: true
        }
      ],
      authenticity: {
        verified: true,
        certificate: 'AUTH-' + Date.now()
      },
      shipping: {
        available: true,
        cost: 25,
        free_shipping: false,
        estimated_days: 5,
        international: true
      },
      created_at: new Date(),
      updated_at: new Date(),
      ...overrides
    };
  }

  /**
   * Assert API error response
   */
  static assertErrorResponse(
    response: supertest.Response,
    expectedStatus: number,
    expectedMessage?: string
  ): void {
    expect(response.status).toBe(expectedStatus);
    expect(response.body).toHaveProperty('error');
    
    if (expectedMessage) {
      expect(response.body.error).toContain(expectedMessage);
    }
  }

  /**
   * Assert successful API response
   */
  static assertSuccessResponse(
    response: supertest.Response,
    expectedStatus = 200
  ): void {
    expect(response.status).toBe(expectedStatus);
    expect(response.body).toBeDefined();
    
    if (response.body.error) {
      throw new Error(`Unexpected error in response: ${response.body.error}`);
    }
  }

  /**
   * Wait for async operation with retry
   */
  static async waitFor(
    fn: () => Promise<boolean>,
    timeout = 5000,
    interval = 100
  ): Promise<void> {
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeout) {
      const result = await fn();
      if (result) {
        return;
      }
      await this.sleep(interval);
    }
    
    throw new Error(`Timeout waiting for condition after ${timeout}ms`);
  }

  /**
   * Sleep for specified milliseconds
   */
  static sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Create test data in Elasticsearch
   */
  static async createElasticsearchData(
    client: any,
    index: string,
    documents: any[]
  ): Promise<void> {
    const body = documents.flatMap(doc => [
      { index: { _index: index, _id: doc.id } },
      doc
    ]);

    await client.bulk({ body });
    await client.indices.refresh({ index });
  }

  /**
   * Clear Elasticsearch index
   */
  static async clearElasticsearchIndex(
    client: any,
    index: string
  ): Promise<void> {
    try {
      await client.deleteByQuery({
        index,
        body: {
          query: { match_all: {} }
        }
      });
    } catch (error) {
      console.warn(`Could not clear index ${index}:`, error);
    }
  }

  /**
   * Mock external service calls
   */
  static mockExternalServices() {
    return {
      stripe: {
        charges: {
          create: jest.fn().mockResolvedValue({
            id: 'ch_test_' + Date.now(),
            amount: 1000,
            currency: 'usd',
            status: 'succeeded'
          })
        },
        refunds: {
          create: jest.fn().mockResolvedValue({
            id: 're_test_' + Date.now(),
            amount: 1000,
            status: 'succeeded'
          })
        }
      },
      sendgrid: {
        send: jest.fn().mockResolvedValue({
          statusCode: 202,
          messageId: 'msg_' + Date.now()
        })
      },
      twilio: {
        messages: {
          create: jest.fn().mockResolvedValue({
            sid: 'SM' + Date.now(),
            status: 'sent'
          })
        }
      }
    };
  }

  /**
   * Assert pagination response
   */
  static assertPaginationResponse(
    response: supertest.Response,
    expectedFields = ['data', 'total', 'page', 'limit']
  ): void {
    expectedFields.forEach(field => {
      expect(response.body).toHaveProperty(field);
    });
    
    expect(Array.isArray(response.body.data)).toBe(true);
    expect(typeof response.body.total).toBe('number');
    expect(typeof response.body.page).toBe('number');
    expect(typeof response.body.limit).toBe('number');
  }

  /**
   * Compare dates with tolerance
   */
  static assertDatesEqual(
    date1: Date | string,
    date2: Date | string,
    toleranceMs = 1000
  ): void {
    const time1 = new Date(date1).getTime();
    const time2 = new Date(date2).getTime();
    const diff = Math.abs(time1 - time2);
    
    expect(diff).toBeLessThanOrEqual(toleranceMs);
  }

  /**
   * Create mock Redis client for testing
   */
  static createMockRedis() {
    const store = new Map<string, any>();
    
    return {
      get: jest.fn((key: string) => Promise.resolve(store.get(key))),
      set: jest.fn((key: string, value: any) => {
        store.set(key, value);
        return Promise.resolve('OK');
      }),
      setex: jest.fn((key: string, ttl: number, value: any) => {
        store.set(key, value);
        return Promise.resolve('OK');
      }),
      del: jest.fn((key: string) => {
        store.delete(key);
        return Promise.resolve(1);
      }),
      exists: jest.fn((key: string) => Promise.resolve(store.has(key) ? 1 : 0)),
      expire: jest.fn(() => Promise.resolve(1)),
      ttl: jest.fn(() => Promise.resolve(-1)),
      flushdb: jest.fn(() => {
        store.clear();
        return Promise.resolve('OK');
      })
    };
  }

  /**
   * Assert WebSocket message
   */
  static async assertWebSocketMessage(
    ws: any,
    expectedType: string,
    timeout = 5000
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`WebSocket message timeout after ${timeout}ms`));
      }, timeout);

      ws.once('message', (data: string) => {
        clearTimeout(timer);
        const message = JSON.parse(data);
        expect(message.type).toBe(expectedType);
        resolve(message);
      });
    });
  }
}