import * as promClient from 'prom-client';
import { Request, Response } from 'express';
import { logger } from '../utils/logger';

export class MetricsCollector {
  private register: promClient.Registry;
  
  // HTTP metrics
  private httpRequestDuration: promClient.Histogram;
  private httpRequestTotal: promClient.Counter;
  private httpRequestErrors: promClient.Counter;
  private httpRequestSize: promClient.Histogram;
  private httpResponseSize: promClient.Histogram;
  
  // Service metrics
  private serviceHealthGauge: promClient.Gauge;
  private circuitBreakerState: promClient.Gauge;
  private cacheHitRate: promClient.Gauge;
  
  // System metrics
  private activeConnections: promClient.Gauge;
  private memoryUsage: promClient.Gauge;
  private cpuUsage: promClient.Gauge;

  constructor() {
    this.register = new promClient.Registry();
    
    // Add default metrics (CPU, memory, etc.)
    promClient.collectDefaultMetrics({ register: this.register });
    
    this.initializeMetrics();
    this.startSystemMetricsCollection();
  }

  private initializeMetrics() {
    // HTTP Request Duration
    this.httpRequestDuration = new promClient.Histogram({
      name: 'http_request_duration_seconds',
      help: 'Duration of HTTP requests in seconds',
      labelNames: ['method', 'route', 'status', 'service'],
      buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5]
    });
    this.register.registerMetric(this.httpRequestDuration);

    // HTTP Request Total
    this.httpRequestTotal = new promClient.Counter({
      name: 'http_requests_total',
      help: 'Total number of HTTP requests',
      labelNames: ['method', 'route', 'status', 'service']
    });
    this.register.registerMetric(this.httpRequestTotal);

    // HTTP Request Errors
    this.httpRequestErrors = new promClient.Counter({
      name: 'http_request_errors_total',
      help: 'Total number of HTTP request errors',
      labelNames: ['method', 'route', 'error_type', 'service']
    });
    this.register.registerMetric(this.httpRequestErrors);

    // Request Size
    this.httpRequestSize = new promClient.Histogram({
      name: 'http_request_size_bytes',
      help: 'Size of HTTP requests in bytes',
      labelNames: ['method', 'route'],
      buckets: [10, 100, 1000, 10000, 100000, 1000000]
    });
    this.register.registerMetric(this.httpRequestSize);

    // Response Size
    this.httpResponseSize = new promClient.Histogram({
      name: 'http_response_size_bytes',
      help: 'Size of HTTP responses in bytes',
      labelNames: ['method', 'route'],
      buckets: [10, 100, 1000, 10000, 100000, 1000000]
    });
    this.register.registerMetric(this.httpResponseSize);

    // Service Health
    this.serviceHealthGauge = new promClient.Gauge({
      name: 'service_health',
      help: 'Health status of services (1 = healthy, 0 = unhealthy)',
      labelNames: ['service']
    });
    this.register.registerMetric(this.serviceHealthGauge);

    // Circuit Breaker State
    this.circuitBreakerState = new promClient.Gauge({
      name: 'circuit_breaker_state',
      help: 'Circuit breaker state (0 = closed, 1 = open, 2 = half-open)',
      labelNames: ['service']
    });
    this.register.registerMetric(this.circuitBreakerState);

    // Cache Hit Rate
    this.cacheHitRate = new promClient.Gauge({
      name: 'cache_hit_rate',
      help: 'Cache hit rate percentage',
      labelNames: ['cache_type']
    });
    this.register.registerMetric(this.cacheHitRate);

    // Active Connections
    this.activeConnections = new promClient.Gauge({
      name: 'gateway_active_connections',
      help: 'Number of active connections'
    });
    this.register.registerMetric(this.activeConnections);

    // Memory Usage
    this.memoryUsage = new promClient.Gauge({
      name: 'nodejs_memory_usage_bytes',
      help: 'Node.js memory usage',
      labelNames: ['type']
    });
    this.register.registerMetric(this.memoryUsage);

    // CPU Usage
    this.cpuUsage = new promClient.Gauge({
      name: 'nodejs_cpu_usage_percentage',
      help: 'Node.js CPU usage percentage'
    });
    this.register.registerMetric(this.cpuUsage);
  }

  /**
   * Track HTTP request metrics
   */
  trackHttpRequest(
    method: string,
    route: string,
    status: number,
    duration: number,
    service?: string,
    requestSize?: number,
    responseSize?: number
  ) {
    const labels = {
      method,
      route: this.normalizeRoute(route),
      status: status.toString(),
      service: service || 'gateway'
    };

    this.httpRequestDuration.observe(labels, duration / 1000);
    this.httpRequestTotal.inc(labels);

    if (requestSize) {
      this.httpRequestSize.observe({ method, route: this.normalizeRoute(route) }, requestSize);
    }

    if (responseSize) {
      this.httpResponseSize.observe({ method, route: this.normalizeRoute(route) }, responseSize);
    }

    if (status >= 400) {
      const errorType = status >= 500 ? 'server_error' : 'client_error';
      this.httpRequestErrors.inc({
        method,
        route: this.normalizeRoute(route),
        error_type: errorType,
        service: service || 'gateway'
      });
    }
  }

  /**
   * Update service health metric
   */
  updateServiceHealth(service: string, healthy: boolean) {
    this.serviceHealthGauge.set({ service }, healthy ? 1 : 0);
  }

  /**
   * Update circuit breaker state
   */
  updateCircuitBreakerState(service: string, state: 'closed' | 'open' | 'half-open') {
    const stateValue = state === 'closed' ? 0 : state === 'open' ? 1 : 2;
    this.circuitBreakerState.set({ service }, stateValue);
  }

  /**
   * Update cache metrics
   */
  updateCacheMetrics(hits: number, total: number, cacheType: string = 'default') {
    const hitRate = total > 0 ? (hits / total) * 100 : 0;
    this.cacheHitRate.set({ cache_type: cacheType }, hitRate);
  }

  /**
   * Update active connections
   */
  updateActiveConnections(count: number) {
    this.activeConnections.set(count);
  }

  /**
   * Start collecting system metrics
   */
  private startSystemMetricsCollection() {
    setInterval(() => {
      const memUsage = process.memoryUsage();
      
      this.memoryUsage.set({ type: 'rss' }, memUsage.rss);
      this.memoryUsage.set({ type: 'heap_total' }, memUsage.heapTotal);
      this.memoryUsage.set({ type: 'heap_used' }, memUsage.heapUsed);
      this.memoryUsage.set({ type: 'external' }, memUsage.external);
      
      // CPU usage (simplified)
      const cpuUsage = process.cpuUsage();
      const totalCpu = (cpuUsage.user + cpuUsage.system) / 1000000; // Convert to seconds
      this.cpuUsage.set(totalCpu);
    }, 10000); // Every 10 seconds
  }

  /**
   * Normalize route for metrics (replace IDs with placeholders)
   */
  private normalizeRoute(route: string): string {
    return route
      .replace(/\/\d+/g, '/:id')
      .replace(/\/[a-f0-9-]{36}/gi, '/:uuid')
      .replace(/\?.*$/, '');
  }

  /**
   * Get metrics for Prometheus endpoint
   */
  async getMetrics(): Promise<string> {
    return this.register.metrics();
  }

  /**
   * Get metrics in JSON format
   */
  async getMetricsJson() {
    return this.register.getMetricsAsJSON();
  }

  /**
   * Express middleware for tracking requests
   */
  middleware() {
    return (req: Request & { startTime?: number; serviceName?: string }, res: Response, next: Function) => {
      req.startTime = Date.now();

      // Track request size
      const requestSize = parseInt(req.headers['content-length'] || '0');

      // Override res.end to capture metrics
      const originalEnd = res.end;
      res.end = function(...args: any[]) {
        const duration = Date.now() - (req.startTime || Date.now());
        const responseSize = parseInt(res.getHeader('content-length') as string || '0');

        metricsCollector.trackHttpRequest(
          req.method,
          req.route?.path || req.path,
          res.statusCode,
          duration,
          req.serviceName,
          requestSize,
          responseSize
        );

        return originalEnd.apply(res, args);
      };

      next();
    };
  }

  /**
   * Create custom metric
   */
  createCustomMetric(
    name: string,
    help: string,
    type: 'counter' | 'gauge' | 'histogram',
    labelNames?: string[]
  ) {
    let metric: promClient.Counter | promClient.Gauge | promClient.Histogram;

    switch (type) {
      case 'counter':
        metric = new promClient.Counter({ name, help, labelNames });
        break;
      case 'gauge':
        metric = new promClient.Gauge({ name, help, labelNames });
        break;
      case 'histogram':
        metric = new promClient.Histogram({ name, help, labelNames });
        break;
    }

    this.register.registerMetric(metric);
    return metric;
  }

  /**
   * Reset all metrics
   */
  reset() {
    this.register.resetMetrics();
  }
}

// Export singleton instance
export const metricsCollector = new MetricsCollector();