import request from 'supertest';
import express from 'express';
import { serviceRegistry } from '../services/serviceRegistry';
import { loadBalancer } from '../services/loadBalancer';
import { proxyManager } from '../middleware/serviceProxy';
import { metricsCollector } from '../services/metricsCollector';

/**
 * Smoke Tests for API Gateway
 * These tests verify the critical functionality is working
 */
describe('API Gateway - Smoke Tests', () => {
  let app: express.Application;

  beforeAll(async () => {
    // Import the app after environment setup
    const gatewayModule = await import('../index');
    app = gatewayModule.default || gatewayModule.app;
    
    // Give services time to initialize
    await new Promise(resolve => setTimeout(resolve, 2000));
  });

  afterAll(async () => {
    // Cleanup
    serviceRegistry.stopHealthChecks();
    loadBalancer.shutdown();
    proxyManager.shutdown();
  });

  describe('Core Gateway Functionality', () => {
    test('Health endpoint should return gateway status', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.body).toMatchObject({
        status: expect.stringMatching(/healthy|degraded|unhealthy/),
        service: 'api-gateway',
        uptime: expect.any(Number),
        timestamp: expect.any(String)
      });
    });

    test('Service health status should be available', async () => {
      const response = await request(app)
        .get('/health/services')
        .expect(200);

      expect(response.body).toHaveProperty('services');
      expect(response.body).toHaveProperty('status');
      expect(response.body).toHaveProperty('healthy');
      expect(response.body).toHaveProperty('total');
    });

    test('Metrics endpoint should expose Prometheus metrics', async () => {
      const response = await request(app)
        .get('/metrics/prometheus')
        .expect(200);

      expect(response.text).toContain('# HELP');
      expect(response.text).toContain('# TYPE');
      expect(response.text).toContain('http_request_duration_seconds');
    });
  });

  describe('Service Registry', () => {
    test('Should have all required services registered', () => {
      const services = ['auth', 'search', 'payment', 'notification', 'scraper'];
      
      services.forEach(serviceName => {
        const service = serviceRegistry.getService(serviceName);
        expect(service).toBeDefined();
        expect(service?.url).toBeTruthy();
        expect(service?.healthCheck).toBe('/health');
      });
    });

    test('Should track service health status', () => {
      const healthStatus = serviceRegistry.getHealthStatus();
      
      expect(healthStatus).toHaveProperty('services');
      expect(healthStatus).toHaveProperty('status');
      expect(healthStatus).toHaveProperty('uptime');
      
      // Check individual service health
      const services = Object.keys(healthStatus.services);
      expect(services).toContain('auth');
      expect(services).toContain('search');
    });
  });

  describe('Load Balancer', () => {
    test('Should get next instance for registered services', () => {
      // Register test instances
      loadBalancer.registerInstances('test-service', [
        {
          id: 'test-1',
          url: 'http://localhost:9001',
          healthy: true,
          weight: 1,
          activeConnections: 0,
          totalRequests: 0,
          errorRate: 0,
          responseTime: []
        },
        {
          id: 'test-2',
          url: 'http://localhost:9002',
          healthy: true,
          weight: 1,
          activeConnections: 0,
          totalRequests: 0,
          errorRate: 0,
          responseTime: []
        }
      ]);

      // Should round-robin between instances
      const instance1 = loadBalancer.getNextInstance('test-service');
      const instance2 = loadBalancer.getNextInstance('test-service');
      const instance3 = loadBalancer.getNextInstance('test-service');

      expect(instance1).toBeDefined();
      expect(instance2).toBeDefined();
      expect(instance3).toBeDefined();
      
      // Should cycle back to first instance
      expect(instance3?.id).toBe(instance1?.id);
    });

    test('Should skip unhealthy instances', () => {
      loadBalancer.registerInstances('test-unhealthy', [
        {
          id: 'unhealthy-1',
          url: 'http://localhost:9003',
          healthy: false,
          weight: 1,
          activeConnections: 0,
          totalRequests: 0,
          errorRate: 0,
          responseTime: []
        },
        {
          id: 'healthy-1',
          url: 'http://localhost:9004',
          healthy: true,
          weight: 1,
          activeConnections: 0,
          totalRequests: 0,
          errorRate: 0,
          responseTime: []
        }
      ]);

      // Should only return healthy instance
      const instance1 = loadBalancer.getNextInstance('test-unhealthy');
      const instance2 = loadBalancer.getNextInstance('test-unhealthy');

      expect(instance1?.id).toBe('healthy-1');
      expect(instance2?.id).toBe('healthy-1');
    });

    test('Should provide metrics', () => {
      const metrics = loadBalancer.getMetrics();
      
      expect(metrics).toHaveProperty('strategy');
      expect(metrics).toHaveProperty('services');
      expect(metrics.strategy).toBe('round-robin');
    });
  });

  describe('Circuit Breaker', () => {
    test('Should have circuit breakers for services', () => {
      const stats = proxyManager.getCircuitBreakerStats();
      
      expect(stats).toBeDefined();
      expect(typeof stats).toBe('object');
    });

    test('Circuit breaker should track state', () => {
      // Get circuit breaker for auth service
      const authService = serviceRegistry.getService('auth');
      if (authService) {
        const breaker = proxyManager.getCircuitBreaker('auth');
        
        expect(breaker).toBeDefined();
        expect(breaker.opened).toBe(false); // Should start closed
        expect(breaker.enabled).toBe(true);
      }
    });
  });

  describe('Request Routing', () => {
    test('Should route auth service requests', async () => {
      const response = await request(app)
        .post('/api/auth/health-check')
        .expect((res) => {
          // Expect either success or service unavailable
          expect([200, 503]).toContain(res.status);
        });

      if (response.status === 503) {
        expect(response.body).toHaveProperty('error');
        expect(response.body.service).toBe('auth');
      }
    });

    test('Should route search service requests', async () => {
      const response = await request(app)
        .get('/api/search/health-check')
        .expect((res) => {
          expect([200, 503]).toContain(res.status);
        });

      if (response.status === 503) {
        expect(response.body).toHaveProperty('error');
        expect(response.body.service).toBe('search');
      }
    });

    test('Should add correlation ID to requests', async () => {
      const response = await request(app)
        .get('/api/search/test')
        .expect((res) => {
          expect([200, 404, 503]).toContain(res.status);
        });

      // Response should have correlation ID header
      expect(response.headers).toHaveProperty('x-correlation-id');
      expect(response.headers['x-correlation-id']).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
    });
  });

  describe('Rate Limiting', () => {
    test('Should enforce rate limits', async () => {
      const requests = [];
      
      // Make 100 rapid requests
      for (let i = 0; i < 100; i++) {
        requests.push(
          request(app)
            .get('/api/search/test')
            .set('X-Forwarded-For', '192.168.1.1')
        );
      }

      const responses = await Promise.all(requests);
      const rateLimited = responses.filter(r => r.status === 429);
      
      // Should have some rate limited requests
      expect(rateLimited.length).toBeGreaterThan(0);
      
      if (rateLimited.length > 0) {
        const limitedResponse = rateLimited[0];
        expect(limitedResponse.headers).toHaveProperty('retry-after');
        expect(limitedResponse.headers).toHaveProperty('x-ratelimit-limit');
        expect(limitedResponse.headers).toHaveProperty('x-ratelimit-remaining');
      }
    });
  });

  describe('Metrics Collection', () => {
    test('Should collect request metrics', () => {
      const metrics = metricsCollector.getMetrics();
      
      expect(metrics).toContain('http_request_duration_seconds');
      expect(metrics).toContain('http_requests_total');
      expect(metrics).toContain('circuit_breaker_state');
    });

    test('Should track service-specific metrics', () => {
      metricsCollector.incrementServiceRequest('auth');
      metricsCollector.recordResponseTime('auth', 150);
      
      const metrics = metricsCollector.getMetrics();
      expect(metrics).toContain('service_request_total{service="auth"}');
      expect(metrics).toContain('service_response_time_seconds');
    });
  });

  describe('Error Handling', () => {
    test('Should handle 404 for unknown routes', async () => {
      const response = await request(app)
        .get('/api/unknown/endpoint')
        .expect(404);

      expect(response.body).toHaveProperty('error');
    });

    test('Should handle malformed JSON', async () => {
      const response = await request(app)
        .post('/api/auth/test')
        .set('Content-Type', 'application/json')
        .send('{ invalid json }')
        .expect(400);

      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toContain('JSON');
    });

    test('Should handle large payloads', async () => {
      const largePayload = 'x'.repeat(11 * 1024 * 1024); // 11MB
      
      const response = await request(app)
        .post('/api/auth/test')
        .send({ data: largePayload })
        .expect(413);

      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toContain('too large');
    });
  });

  describe('Composite Endpoints', () => {
    test('Should have composite listing endpoint', async () => {
      const response = await request(app)
        .get('/api/composite/listing/test-id')
        .expect((res) => {
          expect([200, 503]).toContain(res.status);
        });

      if (response.status === 200) {
        expect(response.body).toBeDefined();
      }
    });
  });
});

// Export app for other tests
export { app };