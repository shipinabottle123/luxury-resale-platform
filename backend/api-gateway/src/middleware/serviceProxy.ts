import { Request, Response, NextFunction } from 'express';
import { createProxyMiddleware, Options } from 'http-proxy-middleware';
import CircuitBreaker from 'opossum';
import { serviceRegistry, ServiceEndpoint } from '../services/serviceRegistry';
import { logger } from '../utils/logger';

interface ProxyRequest extends Request {
  serviceName?: string;
  correlationId?: string;
}

class ServiceProxyManager {
  private circuitBreakers: Map<string, CircuitBreaker> = new Map();
  private proxyCache: Map<string, any> = new Map();

  createServiceProxy(serviceName: string) {
    const service = serviceRegistry.getService(serviceName);
    if (!service) {
      throw new Error(`Service ${serviceName} not found`);
    }

    const cachedProxy = this.proxyCache.get(serviceName);
    if (cachedProxy) {
      return cachedProxy;
    }

    const proxyOptions: Options = {
      target: service.url,
      changeOrigin: true,
      timeout: service.timeout,
      proxyTimeout: service.timeout,
      pathRewrite: (path) => {
        return path.replace(`/api/${serviceName}`, '');
      },
      onProxyReq: (proxyReq, req: ProxyRequest) => {
        if (req.correlationId) {
          proxyReq.setHeader('x-correlation-id', req.correlationId);
        }
        if (req.user) {
          proxyReq.setHeader('x-user-id', req.user.id);
          proxyReq.setHeader('x-user-role', req.user.role || 'USER');
        }
      },
      onProxyRes: (proxyRes, req, res) => {
        const duration = Date.now() - (req as any).startTime;
        logger.info(`Proxy response from ${serviceName}`, {
          status: proxyRes.statusCode,
          duration,
          correlationId: (req as ProxyRequest).correlationId
        });
      },
      onError: (err, req, res: Response) => {
        logger.error(`Proxy error for ${serviceName}:`, err);
        
        if (!res.headersSent) {
          res.status(503).json({
            error: 'Service temporarily unavailable',
            service: serviceName,
            correlationId: (req as ProxyRequest).correlationId
          });
        }
      }
    };

    const proxy = createProxyMiddleware(proxyOptions);
    this.proxyCache.set(serviceName, proxy);
    
    return proxy;
  }

  getCircuitBreaker(service: ServiceEndpoint): CircuitBreaker {
    const existing = this.circuitBreakers.get(service.name);
    if (existing) {
      return existing;
    }

    const options = {
      timeout: service.timeout,
      errorThresholdPercentage: 50,
      resetTimeout: 30000,
      rollingCountTimeout: 10000,
      rollingCountBuckets: 10,
      name: service.name,
      fallback: () => {
        return {
          error: 'Service unavailable - circuit breaker open',
          service: service.name
        };
      }
    };

    const breaker = new CircuitBreaker(
      async (req: ProxyRequest, res: Response, next: NextFunction) => {
        return new Promise((resolve, reject) => {
          const proxy = this.createServiceProxy(service.name);
          
          const originalEnd = res.end;
          res.end = function(...args: any[]) {
            originalEnd.apply(res, args);
            resolve(true);
            return res;
          };

          proxy(req, res, (err: any) => {
            if (err) {
              reject(err);
            } else {
              resolve(true);
            }
          });
        });
      },
      options
    );

    breaker.on('open', () => {
      logger.warn(`Circuit breaker opened for ${service.name}`);
    });

    breaker.on('halfOpen', () => {
      logger.info(`Circuit breaker half-open for ${service.name}`);
    });

    breaker.on('close', () => {
      logger.info(`Circuit breaker closed for ${service.name}`);
    });

    this.circuitBreakers.set(service.name, breaker);
    return breaker;
  }

  async proxyWithCircuitBreaker(
    serviceName: string,
    req: ProxyRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const service = serviceRegistry.getService(serviceName);
    if (!service) {
      res.status(404).json({ error: `Service ${serviceName} not found` });
      return;
    }

    if (!service.healthy) {
      res.status(503).json({ 
        error: 'Service unhealthy',
        service: serviceName 
      });
      return;
    }

    try {
      const breaker = this.getCircuitBreaker(service);
      await breaker.fire(req, res, next);
    } catch (error) {
      if (!res.headersSent) {
        res.status(503).json({
          error: error.message || 'Service error',
          service: serviceName
        });
      }
    }
  }

  getCircuitBreakerStats(): Record<string, any> {
    const stats: Record<string, any> = {};
    
    this.circuitBreakers.forEach((breaker, name) => {
      stats[name] = {
        state: breaker.opened ? 'open' : breaker.halfOpen ? 'half-open' : 'closed',
        stats: breaker.stats
      };
    });
    
    return stats;
  }
}

export const proxyManager = new ServiceProxyManager();

export const serviceProxy = (serviceName: string) => {
  return async (req: ProxyRequest, res: Response, next: NextFunction) => {
    req.startTime = Date.now();
    req.serviceName = serviceName;
    
    await proxyManager.proxyWithCircuitBreaker(serviceName, req, res, next);
  };
};