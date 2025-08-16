import express, { Application, Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import { config } from './config';
import { rateLimiter } from './middleware/rateLimiter';
import { authMiddleware } from './middleware/auth';
import { errorHandler } from './middleware/errorHandler';
import { logger } from './utils/logger';
import { healthRouter } from './routes/health';
import { compositeRouter } from './routes/composite';
import { metricsRouter } from './routes/metrics';
import { serviceRegistry } from './services/serviceRegistry';
import { serviceProxy } from './middleware/serviceProxy';
import { RequestTransformer } from './middleware/requestTransformer';
import { loadBalancer, ServiceInstance } from './services/loadBalancer';
import { metricsCollector } from './services/metricsCollector';
import { alertManager } from './services/alertManager';

const app: Application = express();
const PORT = config.PORT || 3000;

// Security middleware
app.use(helmet());
app.use(cors(config.CORS_OPTIONS));
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Metrics middleware
app.use(metricsCollector.middleware());

// Request transformation pipeline
app.use(RequestTransformer.addCorrelationId);
app.use(RequestTransformer.trackResponse);
app.use(RequestTransformer.logRequest);
app.use(RequestTransformer.normalizeQuery);
app.use(RequestTransformer.sanitizeBody);
app.use(RequestTransformer.transformHeaders);

// Global rate limiting
app.use(rateLimiter);

// Health check route with service status
app.use('/health', healthRouter);
app.get('/health/services', (_req: Request, res: Response) => {
  res.json(serviceRegistry.getHealthStatus());
});

// Metrics endpoints
app.use('/metrics', metricsRouter);

// Composite endpoints for aggregated responses
app.use('/api/composite', compositeRouter);

// Route configuration
const routeConfig = [
  // Auth Service Routes
  { path: '/api/auth/*', service: 'auth', auth: false },
  { path: '/api/users/profile', service: 'auth', auth: true },
  { path: '/api/users/favorites', service: 'auth', auth: true },
  { path: '/api/users/alerts', service: 'auth', auth: true },
  
  // Search Service Routes
  { path: '/api/search/*', service: 'search', auth: false },
  { path: '/api/listings/*', service: 'search', auth: false },
  { path: '/api/brands/*', service: 'search', auth: false },
  
  // Payment Service Routes
  { path: '/api/payments/*', service: 'payment', auth: true },
  { path: '/api/webhooks/stripe', service: 'payment', auth: false },
  { path: '/api/webhooks/paypal', service: 'payment', auth: false },
  
  // Notification Service Routes
  { path: '/api/notifications/*', service: 'notification', auth: true },
  
  // Scraper Service Routes (Admin only)
  { path: '/api/scraper/*', service: 'scraper', auth: true, adminOnly: true },
];

// Configure service routing with circuit breakers
routeConfig.forEach(({ path, service, auth, adminOnly }) => {
  const middlewares: any[] = [];
  
  if (auth) {
    middlewares.push(authMiddleware);
  }
  
  if (adminOnly) {
    middlewares.push((req: Request & { user?: any }, res: Response, next: NextFunction) => {
      if (req.user?.role !== 'ADMIN') {
        return res.status(403).json({ error: 'Admin access required' });
      }
      return next();
    });
  }
  
  middlewares.push(serviceProxy(service));
  
  app.use(path, ...middlewares);
});

// Circuit breaker stats endpoint
app.get('/admin/circuit-breakers', authMiddleware, (req: Request & { user?: any }, res: Response) => {
  if (req.user?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  
  const { proxyManager } = require('./middleware/serviceProxy');
  return res.json(proxyManager.getCircuitBreakerStats());
});

// Error handling
app.use(errorHandler);

// Initialize load balancer with service instances
const initializeLoadBalancer = () => {
  // Register initial instances for each service
  const services = ['auth', 'search', 'payment', 'notification', 'scraper'];
  
  services.forEach(service => {
    const serviceConfig = serviceRegistry.getService(service);
    if (serviceConfig) {
      // In production, these would come from service discovery
      const instances: ServiceInstance[] = [
        {
          id: `${service}-1`,
          url: serviceConfig.url,
          healthy: false,
          weight: 1,
          activeConnections: 0,
          totalRequests: 0,
          errorRate: 0,
          responseTime: []
        }
      ];
      
      // In production, add multiple instances
      if (process.env.NODE_ENV === 'production') {
        instances.push({
          id: `${service}-2`,
          url: serviceConfig.url.replace('3001', '3011'), // Different port for instance 2
          healthy: false,
          weight: 1,
          activeConnections: 0,
          totalRequests: 0,
          errorRate: 0,
          responseTime: []
        });
      }
      
      loadBalancer.registerInstances(service, instances);
    }
  });
  
  // Start health checks
  loadBalancer.startHealthChecks(10000);
  
  // Start metrics collection
  loadBalancer.startMetricsCollection(60000);
  
  // Listen to load balancer events
  loadBalancer.on('instance-unhealthy', (instance) => {
    logger.warn(`Instance ${instance.id} marked unhealthy`);
    metricsCollector.updateServiceHealth(instance.id.split('-')[0], false);
  });
  
  loadBalancer.on('instance-healthy', (instance) => {
    logger.info(`Instance ${instance.id} marked healthy`);
    metricsCollector.updateServiceHealth(instance.id.split('-')[0], true);
  });
};

// Start server and initialize services
const server = app.listen(PORT, async () => {
  logger.info(`API Gateway running on port ${PORT}`);
  logger.info(`Environment: ${config.NODE_ENV}`);
  
  // Start health monitoring
  await serviceRegistry.startHealthChecks(30000);
  logger.info('Service health monitoring started');
  
  // Initialize load balancer
  initializeLoadBalancer();
  logger.info('Load balancer initialized');
  
  // Start alert monitoring
  alertManager.startMonitoring(30000);
  logger.info('Alert monitoring started');
  
  // Listen to alerts
  alertManager.on('alert', (alert) => {
    logger.error('Alert triggered:', alert);
  });
  
  alertManager.on('alert-resolved', (alert) => {
    logger.info('Alert resolved:', alert);
  });
  
  // Log metrics endpoint
  logger.info(`Metrics available at http://localhost:${PORT}/metrics/prometheus`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  
  serviceRegistry.stopHealthChecks();
  loadBalancer.shutdown();
  alertManager.stopMonitoring();
  
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
});