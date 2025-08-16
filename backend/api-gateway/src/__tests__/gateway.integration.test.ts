import request from 'supertest';
import express from 'express';
import { TestHelpers } from '../../../tests/utils/testHelpers';
import { TestDataBuilder } from '../../../tests/fixtures/testDataBuilder';
import { testEnvironment } from '../../../tests/setup/testEnvironment';

describe('API Gateway - Integration Tests', () => {
  let app: express.Application;
  let authToken: string;
  let adminToken: string;

  beforeAll(async () => {
    // Setup test environment
    await testEnvironment.setup();
    
    // Import app after environment is ready
    const { app: application } = await import('../index');
    app = application;

    // Create test users and get tokens
    const userAuth = await TestHelpers.createAuthenticatedUser('USER');
    const adminAuth = await TestHelpers.createAuthenticatedUser('ADMIN');
    
    authToken = userAuth.accessToken;
    adminToken = adminAuth.accessToken;
  });

  afterAll(async () => {
    await testEnvironment.teardown();
  });

  describe('Health Check', () => {
    it('should return healthy status', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.body).toMatchObject({
        status: 'healthy',
        service: 'api-gateway',
        uptime: expect.any(Number),
        timestamp: expect.any(String)
      });
    });

    it('should include service health statuses', async () => {
      const response = await request(app)
        .get('/health/detailed')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('services');
      expect(response.body.services).toMatchObject({
        auth: expect.any(String),
        search: expect.any(String),
        payment: expect.any(String),
        notification: expect.any(String)
      });
    });
  });

  describe('Authentication Middleware', () => {
    it('should reject requests without token', async () => {
      const response = await request(app)
        .get('/api/v1/user/profile')
        .expect(401);

      expect(response.body.error).toContain('No token provided');
    });

    it('should reject requests with invalid token', async () => {
      const response = await request(app)
        .get('/api/v1/user/profile')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);

      expect(response.body.error).toContain('Invalid token');
    });

    it('should accept valid token', async () => {
      const response = await request(app)
        .get('/api/v1/user/profile')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('user');
    });

    it('should enforce role-based access', async () => {
      // User trying to access admin endpoint
      await request(app)
        .get('/api/v1/admin/users')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(403);

      // Admin accessing admin endpoint
      await request(app)
        .get('/api/v1/admin/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
    });
  });

  describe('Rate Limiting', () => {
    it('should rate limit excessive requests', async () => {
      const endpoint = '/api/v1/search';
      const requests = [];

      // Make 100 requests quickly
      for (let i = 0; i < 100; i++) {
        requests.push(
          request(app)
            .get(endpoint)
            .query({ q: 'test' })
        );
      }

      const responses = await Promise.all(requests);
      
      // Some should be rate limited
      const rateLimited = responses.filter(r => r.status === 429);
      expect(rateLimited.length).toBeGreaterThan(0);
      
      // Check rate limit headers
      const limitedResponse = rateLimited[0];
      expect(limitedResponse.headers).toHaveProperty('x-ratelimit-limit');
      expect(limitedResponse.headers).toHaveProperty('x-ratelimit-remaining');
      expect(limitedResponse.headers).toHaveProperty('retry-after');
    });

    it('should have different limits for authenticated users', async () => {
      const requests = [];

      // Authenticated users should have higher limits
      for (let i = 0; i < 200; i++) {
        requests.push(
          request(app)
            .get('/api/v1/search')
            .set('Authorization', `Bearer ${authToken}`)
            .query({ q: 'test' })
        );
      }

      const responses = await Promise.all(requests);
      const rateLimited = responses.filter(r => r.status === 429);
      
      // Should handle more requests before rate limiting
      expect(rateLimited.length).toBeLessThan(50);
    });
  });

  describe('Request Validation', () => {
    it('should validate request body schema', async () => {
      const invalidData = {
        email: 'not-an-email',
        password: '123' // Too short
      };

      const response = await request(app)
        .post('/api/v1/auth/register')
        .send(invalidData)
        .expect(400);

      expect(response.body.error).toContain('Validation failed');
      expect(response.body.details).toBeInstanceOf(Array);
    });

    it('should sanitize input data', async () => {
      const maliciousData = {
        email: 'test@test.com',
        name: '<script>alert("XSS")</script>',
        bio: 'Normal text with <b>HTML</b>'
      };

      const response = await request(app)
        .put('/api/v1/user/profile')
        .set('Authorization', `Bearer ${authToken}`)
        .send(maliciousData)
        .expect(200);

      // Check that HTML/scripts are sanitized
      expect(response.body.profile.name).not.toContain('<script>');
      expect(response.body.profile.bio).not.toContain('<b>');
    });

    it('should validate query parameters', async () => {
      const response = await request(app)
        .get('/api/v1/listings')
        .query({
          page: 'not-a-number',
          limit: 1000 // Too high
        })
        .expect(400);

      expect(response.body.error).toContain('Invalid query parameters');
    });
  });

  describe('Service Proxying', () => {
    it('should proxy requests to auth service', async () => {
      const response = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'user@test.com',
          password: 'password123'
        })
        .expect(200);

      expect(response.body).toHaveProperty('accessToken');
      expect(response.body).toHaveProperty('refreshToken');
    });

    it('should proxy requests to search service', async () => {
      const response = await request(app)
        .get('/api/v1/search')
        .query({
          q: 'gucci bag',
          category: 'bags'
        })
        .expect(200);

      expect(response.body).toHaveProperty('results');
      expect(response.body).toHaveProperty('total');
      expect(response.body).toHaveProperty('facets');
    });

    it('should handle service timeouts', async () => {
      // Mock a slow service
      jest.spyOn(global, 'fetch').mockImplementationOnce(
        () => new Promise(resolve => setTimeout(resolve, 35000))
      );

      const response = await request(app)
        .get('/api/v1/slow-endpoint')
        .expect(504);

      expect(response.body.error).toContain('Gateway timeout');
    });

    it('should handle service errors', async () => {
      // Mock service error
      jest.spyOn(global, 'fetch').mockRejectedValueOnce(
        new Error('Service unavailable')
      );

      const response = await request(app)
        .get('/api/v1/error-endpoint')
        .expect(503);

      expect(response.body.error).toContain('Service unavailable');
    });
  });

  describe('Circuit Breaker', () => {
    it('should open circuit after failures', async () => {
      const endpoint = '/api/v1/unreliable-service';
      
      // Mock service failures
      let callCount = 0;
      jest.spyOn(global, 'fetch').mockImplementation(() => {
        callCount++;
        return Promise.reject(new Error('Service error'));
      });

      // Make requests until circuit opens
      const responses = [];
      for (let i = 0; i < 10; i++) {
        const response = await request(app)
          .get(endpoint)
          .set('Authorization', `Bearer ${authToken}`);
        responses.push(response);
      }

      // Circuit should be open after threshold
      const openCircuitResponses = responses.filter(
        r => r.status === 503 && r.body.error?.includes('Circuit breaker open')
      );
      
      expect(openCircuitResponses.length).toBeGreaterThan(0);
      
      // Verify calls stopped after circuit opened
      expect(callCount).toBeLessThan(10);
    });
  });

  describe('Response Caching', () => {
    it('should cache GET requests', async () => {
      const endpoint = '/api/v1/listings/popular';
      
      // First request - not cached
      const response1 = await request(app)
        .get(endpoint)
        .expect(200);
      
      expect(response1.headers['x-cache']).toBe('MISS');
      
      // Second request - should be cached
      const response2 = await request(app)
        .get(endpoint)
        .expect(200);
      
      expect(response2.headers['x-cache']).toBe('HIT');
      expect(response2.body).toEqual(response1.body);
    });

    it('should not cache POST requests', async () => {
      const endpoint = '/api/v1/listings';
      const data = TestDataBuilder.listing();
      
      const response1 = await request(app)
        .post(endpoint)
        .set('Authorization', `Bearer ${authToken}`)
        .send(data)
        .expect(201);
      
      expect(response1.headers['x-cache']).toBeUndefined();
      
      const response2 = await request(app)
        .post(endpoint)
        .set('Authorization', `Bearer ${authToken}`)
        .send(data)
        .expect(201);
      
      expect(response2.headers['x-cache']).toBeUndefined();
      // Different IDs for different creates
      expect(response2.body.id).not.toBe(response1.body.id);
    });

    it('should invalidate cache on mutation', async () => {
      const listingId = 'test-listing-123';
      
      // GET request - cache miss
      await request(app)
        .get(`/api/v1/listings/${listingId}`)
        .expect(200);
      
      // GET request - cache hit
      const cachedResponse = await request(app)
        .get(`/api/v1/listings/${listingId}`)
        .expect(200);
      
      expect(cachedResponse.headers['x-cache']).toBe('HIT');
      
      // UPDATE request - should invalidate cache
      await request(app)
        .put(`/api/v1/listings/${listingId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ price: 2000 })
        .expect(200);
      
      // GET request - cache miss after invalidation
      const afterUpdate = await request(app)
        .get(`/api/v1/listings/${listingId}`)
        .expect(200);
      
      expect(afterUpdate.headers['x-cache']).toBe('MISS');
    });
  });

  describe('Request Transformation', () => {
    it('should transform request headers', async () => {
      const response = await request(app)
        .get('/api/v1/echo-headers')
        .set('X-Custom-Header', 'test-value')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      // Check that gateway added required headers
      expect(response.body.headers).toHaveProperty('x-request-id');
      expect(response.body.headers).toHaveProperty('x-forwarded-for');
      expect(response.body.headers).toHaveProperty('x-gateway-version');
    });

    it('should add correlation ID', async () => {
      const response = await request(app)
        .get('/api/v1/test')
        .expect(200);

      expect(response.headers).toHaveProperty('x-correlation-id');
      
      // Correlation ID should be UUID format
      const correlationId = response.headers['x-correlation-id'];
      expect(correlationId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
    });
  });

  describe('Error Handling', () => {
    it('should handle 404 errors', async () => {
      const response = await request(app)
        .get('/api/v1/non-existent-endpoint')
        .expect(404);

      expect(response.body).toMatchObject({
        error: 'Not found',
        path: '/api/v1/non-existent-endpoint',
        timestamp: expect.any(String)
      });
    });

    it('should handle malformed JSON', async () => {
      const response = await request(app)
        .post('/api/v1/test')
        .set('Content-Type', 'application/json')
        .send('{ invalid json }')
        .expect(400);

      expect(response.body.error).toContain('Invalid JSON');
    });

    it('should handle large payloads', async () => {
      const largePayload = {
        data: 'x'.repeat(11 * 1024 * 1024) // 11MB
      };

      const response = await request(app)
        .post('/api/v1/test')
        .send(largePayload)
        .expect(413);

      expect(response.body.error).toContain('Payload too large');
    });
  });

  describe('Metrics and Monitoring', () => {
    it('should expose metrics endpoint', async () => {
      const response = await request(app)
        .get('/metrics')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      // Prometheus format
      expect(response.text).toContain('# HELP');
      expect(response.text).toContain('# TYPE');
      expect(response.text).toContain('http_request_duration_seconds');
      expect(response.text).toContain('http_requests_total');
    });

    it('should track request metrics', async () => {
      // Make some requests
      await request(app).get('/api/v1/test').expect(200);
      await request(app).get('/api/v1/test').expect(200);
      await request(app).post('/api/v1/test').send({}).expect(200);

      const response = await request(app)
        .get('/metrics')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      // Check that metrics were recorded
      expect(response.text).toMatch(/http_requests_total.*method="GET".*3/);
      expect(response.text).toMatch(/http_requests_total.*method="POST".*1/);
    });
  });
});