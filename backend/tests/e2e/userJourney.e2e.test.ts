import request from 'supertest';
import { TestHelpers } from '../utils/testHelpers';
import { TestDataBuilder } from '../fixtures/testDataBuilder';
import { testEnvironment } from '../setup/testEnvironment';

/**
 * E2E Test: Complete User Journey
 * Tests a realistic user flow from registration to purchase
 */
describe('E2E - User Journey', () => {
  let app: any;
  let userEmail: string;
  let userPassword: string;
  let accessToken: string;
  let userId: string;
  let listingId: string;
  let orderId: string;

  beforeAll(async () => {
    await testEnvironment.setup();
    const { app: application } = await import('../../api-gateway/src/index');
    app = application;
    
    userEmail = `e2e-test-${Date.now()}@test.com`;
    userPassword = 'SecurePassword123!';
  });

  afterAll(async () => {
    await testEnvironment.cleanupTestData();
    await testEnvironment.teardown();
  });

  describe('User Registration and Onboarding', () => {
    it('should register a new user', async () => {
      const response = await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: userEmail,
          password: userPassword,
          firstName: 'John',
          lastName: 'Doe',
          acceptTerms: true
        })
        .expect(201);

      expect(response.body).toMatchObject({
        message: 'Registration successful',
        user: {
          email: userEmail,
          isVerified: false
        }
      });

      userId = response.body.user.id;
    });

    it('should send verification email', async () => {
      // In real scenario, this would check email service
      // For testing, we'll verify the job was queued
      const job = await TestHelpers.waitForJob('email.send');
      expect(job).toBeTruthy();
    });

    it('should verify email with token', async () => {
      // Simulate email verification
      const verificationToken = 'test-verification-token';
      
      const response = await request(app)
        .post('/api/v1/auth/verify-email')
        .send({
          token: verificationToken,
          email: userEmail
        })
        .expect(200);

      expect(response.body.message).toContain('Email verified');
    });

    it('should login with verified account', async () => {
      const response = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: userEmail,
          password: userPassword
        })
        .expect(200);

      expect(response.body).toHaveProperty('accessToken');
      expect(response.body).toHaveProperty('refreshToken');
      expect(response.body.user).toMatchObject({
        email: userEmail,
        isVerified: true
      });

      accessToken = response.body.accessToken;
    });

    it('should complete user profile', async () => {
      const response = await request(app)
        .put('/api/v1/user/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          phoneNumber: '+1234567890',
          preferences: {
            brands: ['gucci', 'prada'],
            categories: ['bags', 'shoes'],
            priceRange: { min: 500, max: 5000 }
          },
          notifications: {
            priceDrops: true,
            newArrivals: true,
            recommendations: true
          }
        })
        .expect(200);

      expect(response.body.profile).toMatchObject({
        phoneNumber: '+1234567890',
        preferences: expect.objectContaining({
          brands: expect.arrayContaining(['gucci', 'prada'])
        })
      });
    });
  });

  describe('Product Discovery and Search', () => {
    it('should search for products', async () => {
      const response = await request(app)
        .get('/api/v1/search')
        .query({
          q: 'gucci bag',
          category: 'bags',
          minPrice: 500,
          maxPrice: 2000
        })
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body).toMatchObject({
        results: expect.any(Array),
        total: expect.any(Number),
        facets: expect.objectContaining({
          brands: expect.any(Array),
          priceRanges: expect.any(Array),
          conditions: expect.any(Array)
        })
      });

      // Save a listing for later
      if (response.body.results.length > 0) {
        listingId = response.body.results[0].id;
      }
    });

    it('should get autocomplete suggestions', async () => {
      const response = await request(app)
        .get('/api/v1/search/autocomplete')
        .query({ q: 'guc' })
        .expect(200);

      expect(response.body.suggestions).toContain('gucci');
    });

    it('should view product details', async () => {
      if (!listingId) {
        // Create a listing if search returned nothing
        const listing = TestDataBuilder.listing();
        const createResponse = await request(app)
          .post('/api/v1/listings')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(listing)
          .expect(201);
        
        listingId = createResponse.body.id;
      }

      const response = await request(app)
        .get(`/api/v1/listings/${listingId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body).toMatchObject({
        id: listingId,
        title: expect.any(String),
        price: expect.objectContaining({
          amount: expect.any(Number),
          currency: expect.any(String)
        }),
        seller: expect.any(Object),
        images: expect.any(Array)
      });
    });

    it('should get similar products', async () => {
      const response = await request(app)
        .get(`/api/v1/listings/${listingId}/similar`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.similar).toBeInstanceOf(Array);
      expect(response.body.similar.length).toBeGreaterThan(0);
    });
  });

  describe('User Interactions', () => {
    it('should add item to wishlist', async () => {
      const response = await request(app)
        .post('/api/v1/user/wishlist')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ listingId })
        .expect(201);

      expect(response.body.message).toContain('Added to wishlist');
    });

    it('should set price alert', async () => {
      const response = await request(app)
        .post('/api/v1/user/alerts')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          listingId,
          type: 'price_drop',
          targetPrice: 800
        })
        .expect(201);

      expect(response.body.alert).toMatchObject({
        listingId,
        type: 'price_drop',
        targetPrice: 800,
        active: true
      });
    });

    it('should get personalized recommendations', async () => {
      const response = await request(app)
        .get('/api/v1/user/recommendations')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.recommendations).toBeInstanceOf(Array);
      expect(response.body.recommendations.length).toBeGreaterThan(0);
      
      // Should include items matching user preferences
      const hasPreferredBrand = response.body.recommendations.some(
        (item: any) => ['gucci', 'prada'].includes(item.brand.toLowerCase())
      );
      expect(hasPreferredBrand).toBe(true);
    });
  });

  describe('Purchase Flow', () => {
    it('should add item to cart', async () => {
      const response = await request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          listingId,
          quantity: 1
        })
        .expect(201);

      expect(response.body.cart).toMatchObject({
        items: expect.arrayContaining([
          expect.objectContaining({
            listingId,
            quantity: 1
          })
        ]),
        subtotal: expect.any(Number)
      });
    });

    it('should calculate shipping', async () => {
      const response = await request(app)
        .post('/api/v1/cart/shipping')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          address: TestDataBuilder.address(),
          method: 'standard'
        })
        .expect(200);

      expect(response.body).toMatchObject({
        shippingCost: expect.any(Number),
        estimatedDays: expect.any(Number),
        tax: expect.any(Number),
        total: expect.any(Number)
      });
    });

    it('should create checkout session', async () => {
      const response = await request(app)
        .post('/api/v1/checkout/session')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          shippingAddress: TestDataBuilder.address(),
          billingAddress: TestDataBuilder.address(),
          paymentMethod: 'card'
        })
        .expect(201);

      expect(response.body).toMatchObject({
        sessionId: expect.any(String),
        clientSecret: expect.any(String),
        amount: expect.any(Number)
      });
    });

    it('should process payment', async () => {
      const response = await request(app)
        .post('/api/v1/checkout/payment')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          paymentMethodId: 'pm_test_success',
          savePaymentMethod: true
        })
        .expect(200);

      expect(response.body).toMatchObject({
        status: 'succeeded',
        order: expect.objectContaining({
          id: expect.any(String),
          status: 'processing',
          total: expect.any(Number)
        })
      });

      orderId = response.body.order.id;
    });

    it('should receive order confirmation', async () => {
      // Check that confirmation email was queued
      const job = await TestHelpers.waitForJob('email.send');
      expect(job).toMatchObject({
        template: 'order-confirmation',
        data: expect.objectContaining({
          orderId
        })
      });
    });
  });

  describe('Post-Purchase', () => {
    it('should track order status', async () => {
      const response = await request(app)
        .get(`/api/v1/orders/${orderId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body).toMatchObject({
        id: orderId,
        status: expect.stringMatching(/processing|shipped|delivered/),
        trackingNumber: expect.any(String),
        estimatedDelivery: expect.any(String)
      });
    });

    it('should get order history', async () => {
      const response = await request(app)
        .get('/api/v1/user/orders')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.orders).toBeInstanceOf(Array);
      expect(response.body.orders).toContainEqual(
        expect.objectContaining({
          id: orderId
        })
      );
    });

    it('should leave product review', async () => {
      const response = await request(app)
        .post(`/api/v1/listings/${listingId}/reviews`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          rating: 5,
          title: 'Excellent product!',
          comment: 'Exactly as described, fast shipping',
          verifiedPurchase: true
        })
        .expect(201);

      expect(response.body.review).toMatchObject({
        rating: 5,
        userId,
        listingId,
        verifiedPurchase: true
      });
    });
  });

  describe('Account Management', () => {
    it('should update notification preferences', async () => {
      const response = await request(app)
        .put('/api/v1/user/notifications')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          email: {
            priceDrops: false,
            newArrivals: true,
            orderUpdates: true
          },
          push: {
            enabled: true,
            token: 'fcm-token-123'
          }
        })
        .expect(200);

      expect(response.body.preferences).toMatchObject({
        email: expect.objectContaining({
          priceDrops: false,
          newArrivals: true
        })
      });
    });

    it('should manage saved payment methods', async () => {
      // List saved methods
      const listResponse = await request(app)
        .get('/api/v1/user/payment-methods')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(listResponse.body.paymentMethods).toBeInstanceOf(Array);

      // Add new method
      const addResponse = await request(app)
        .post('/api/v1/user/payment-methods')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          type: 'card',
          token: 'pm_test_visa'
        })
        .expect(201);

      expect(addResponse.body.paymentMethod).toMatchObject({
        type: 'card',
        last4: '4242',
        isDefault: false
      });
    });

    it('should export user data (GDPR)', async () => {
      const response = await request(app)
        .post('/api/v1/user/export-data')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(202);

      expect(response.body).toMatchObject({
        message: 'Data export initiated',
        estimatedTime: expect.any(String)
      });

      // Check that export job was queued
      const job = await TestHelpers.waitForJob('user.export');
      expect(job).toMatchObject({
        userId,
        format: 'json'
      });
    });

    it('should handle account deletion', async () => {
      const response = await request(app)
        .delete('/api/v1/user/account')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          password: userPassword,
          reason: 'testing',
          feedback: 'Great platform!'
        })
        .expect(200);

      expect(response.body.message).toContain('Account scheduled for deletion');

      // Verify user cannot login after deletion
      await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: userEmail,
          password: userPassword
        })
        .expect(401);
    });
  });
});

/**
 * E2E Test: Admin Operations
 */
describe('E2E - Admin Operations', () => {
  let app: any;
  let adminToken: string;
  let suspiciousUserId: string;

  beforeAll(async () => {
    const { app: application } = await import('../../api-gateway/src/index');
    app = application;

    const adminAuth = await TestHelpers.createAuthenticatedUser('ADMIN');
    adminToken = adminAuth.accessToken;
  });

  describe('Platform Management', () => {
    it('should view platform statistics', async () => {
      const response = await request(app)
        .get('/api/v1/admin/statistics')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toMatchObject({
        users: expect.objectContaining({
          total: expect.any(Number),
          active: expect.any(Number),
          new: expect.any(Number)
        }),
        listings: expect.objectContaining({
          total: expect.any(Number),
          active: expect.any(Number)
        }),
        orders: expect.objectContaining({
          total: expect.any(Number),
          revenue: expect.any(Number)
        })
      });
    });

    it('should manage platform rules', async () => {
      const response = await request(app)
        .put('/api/v1/admin/platform-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          domain: 'test-platform.com',
          canScrape: true,
          rateLimit: 10,
          requiresAuth: false
        })
        .expect(200);

      expect(response.body.rule).toMatchObject({
        domain: 'test-platform.com',
        canScrape: true,
        rateLimit: 10
      });
    });

    it('should moderate listings', async () => {
      // Flag inappropriate listing
      const response = await request(app)
        .post('/api/v1/admin/moderate/listings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          listingId: 'suspicious-listing-123',
          action: 'remove',
          reason: 'counterfeit',
          notifyUser: true
        })
        .expect(200);

      expect(response.body).toMatchObject({
        action: 'removed',
        listingId: 'suspicious-listing-123',
        reason: 'counterfeit'
      });
    });

    it('should handle user reports', async () => {
      const response = await request(app)
        .get('/api/v1/admin/reports')
        .set('Authorization', `Bearer ${adminToken}`)
        .query({
          status: 'pending',
          type: 'fraud'
        })
        .expect(200);

      expect(response.body.reports).toBeInstanceOf(Array);
      
      if (response.body.reports.length > 0) {
        // Process a report
        const report = response.body.reports[0];
        
        await request(app)
          .put(`/api/v1/admin/reports/${report.id}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            status: 'resolved',
            action: 'user_warned',
            notes: 'First offense, warning issued'
          })
          .expect(200);
      }
    });
  });
});