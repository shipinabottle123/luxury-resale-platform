import { Router, Request, Response } from 'express';
import { metricsCollector } from '../services/metricsCollector';
import { loadBalancer } from '../services/loadBalancer';
import { serviceRegistry } from '../services/serviceRegistry';
import { cacheMiddleware } from '../middleware/cacheMiddleware';
import { alertManager } from '../services/alertManager';
import { authMiddleware } from '../middleware/auth';

interface AuthRequest extends Request {
  user?: any;
}

export const metricsRouter = Router();

/**
 * Prometheus metrics endpoint
 */
metricsRouter.get('/prometheus', async (req: Request, res: Response) => {
  try {
    const metrics = await metricsCollector.getMetrics();
    res.set('Content-Type', 'text/plain');
    res.send(metrics);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get metrics' });
  }
});

/**
 * JSON metrics endpoint
 */
metricsRouter.get('/json', async (req: Request, res: Response) => {
  try {
    const metrics = await metricsCollector.getMetricsJson();
    res.json(metrics);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get metrics' });
  }
});

/**
 * Load balancer metrics
 */
metricsRouter.get('/load-balancer', authMiddleware, (req: AuthRequest, res: Response) => {
  if (req.user?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const metrics = loadBalancer.getMetrics();
  res.json(metrics);
});

/**
 * Service health metrics
 */
metricsRouter.get('/services/health', (req: Request, res: Response) => {
  const health = serviceRegistry.getHealthStatus();
  
  // Update Prometheus metrics
  Object.entries(health).forEach(([service, status]: [string, any]) => {
    metricsCollector.updateServiceHealth(service, status.healthy);
  });

  res.json(health);
});

/**
 * Cache statistics
 */
metricsRouter.get('/cache/stats', authMiddleware, async (req: AuthRequest, res: Response) => {
  if (req.user?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const stats = await cacheMiddleware.getStats();
  res.json(stats);
});

/**
 * Circuit breaker statistics
 */
metricsRouter.get('/circuit-breakers', authMiddleware, (req: AuthRequest, res: Response) => {
  if (req.user?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const { proxyManager } = require('../middleware/serviceProxy');
  const stats = proxyManager.getCircuitBreakerStats();
  
  // Update Prometheus metrics
  Object.entries(stats).forEach(([service, stat]: [string, any]) => {
    const state = stat.state === 'open' ? 'open' : 
                  stat.state === 'half-open' ? 'half-open' : 'closed';
    metricsCollector.updateCircuitBreakerState(service, state);
  });

  res.json(stats);
});

/**
 * Real-time dashboard metrics
 */
metricsRouter.get('/dashboard', authMiddleware, async (req: AuthRequest, res: Response) => {
  if (req.user?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const [services, loadBalancerMetrics, cacheStats] = await Promise.all([
    serviceRegistry.getHealthStatus(),
    Promise.resolve(loadBalancer.getMetrics()),
    cacheMiddleware.getStats()
  ]);

  const { proxyManager } = require('../middleware/serviceProxy');
  const circuitBreakers = proxyManager.getCircuitBreakerStats();

  const systemMetrics = {
    memory: process.memoryUsage(),
    uptime: process.uptime(),
    cpu: process.cpuUsage(),
    versions: process.versions
  };

  res.json({
    timestamp: new Date().toISOString(),
    services,
    loadBalancer: loadBalancerMetrics,
    cache: cacheStats,
    circuitBreakers,
    system: systemMetrics
  });
});

/**
 * Custom metric tracking endpoint
 */
metricsRouter.post('/custom', authMiddleware, (req: AuthRequest, res: Response) => {
  if (req.user?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const { name, value, type = 'counter', labels = {} } = req.body;

  if (!name || value === undefined) {
    return res.status(400).json({ error: 'Name and value are required' });
  }

  try {
    // Get or create custom metric
    let metric = (metricsCollector as any)[`custom_${name}`];
    
    if (!metric) {
      metric = metricsCollector.createCustomMetric(
        `custom_${name}`,
        `Custom metric: ${name}`,
        type as any,
        Object.keys(labels)
      );
      (metricsCollector as any)[`custom_${name}`] = metric;
    }

    // Update metric based on type
    switch (type) {
      case 'counter':
        metric.inc(labels, value);
        break;
      case 'gauge':
        metric.set(labels, value);
        break;
      case 'histogram':
        metric.observe(labels, value);
        break;
    }

    res.json({ success: true, metric: name, value, type });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update metric' });
  }
});

/**
 * Reset metrics
 */
metricsRouter.post('/reset', authMiddleware, (req: AuthRequest, res: Response) => {
  if (req.user?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  metricsCollector.reset();
  res.json({ message: 'Metrics reset successfully' });
});

/**
 * Get active alerts
 */
metricsRouter.get('/alerts', authMiddleware, (req: AuthRequest, res: Response) => {
  if (req.user?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const activeAlerts = alertManager.getActiveAlerts();
  const allAlerts = alertManager.getAllAlerts();
  
  res.json({
    active: activeAlerts,
    total: allAlerts.length,
    resolved: allAlerts.filter(a => a.resolved).length,
    critical: activeAlerts.filter(a => a.severity === 'critical').length,
    warning: activeAlerts.filter(a => a.severity === 'warning').length,
    info: activeAlerts.filter(a => a.severity === 'info').length
  });
});

/**
 * Clear old alerts
 */
metricsRouter.post('/alerts/clear', authMiddleware, (req: AuthRequest, res: Response) => {
  if (req.user?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Admin access required' });
  }

  const { olderThanHours = 24 } = req.body;
  alertManager.clearOldAlerts(olderThanHours * 3600000);
  
  res.json({ message: `Cleared alerts older than ${olderThanHours} hours` });
});