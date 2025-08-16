import { logger } from '../utils/logger';
import axios from 'axios';

export interface ServiceEndpoint {
  name: string;
  url: string;
  healthCheck: string;
  timeout: number;
  retries: number;
  healthy?: boolean;
  lastHealthCheck?: Date;
}

export class ServiceRegistry {
  private services: Map<string, ServiceEndpoint>;
  private healthCheckInterval: NodeJS.Timer | null = null;

  constructor() {
    this.services = new Map();
    this.initializeServices();
  }

  private initializeServices(): void {
    const serviceConfigs: ServiceEndpoint[] = [
      {
        name: 'auth',
        url: process.env.AUTH_SERVICE_URL || 'http://localhost:3001',
        healthCheck: '/health',
        timeout: 5000,
        retries: 3
      },
      {
        name: 'search',
        url: process.env.SEARCH_SERVICE_URL || 'http://localhost:3002',
        healthCheck: '/health',
        timeout: 10000,
        retries: 2
      },
      {
        name: 'scraper',
        url: process.env.SCRAPER_SERVICE_URL || 'http://localhost:3003',
        healthCheck: '/health',
        timeout: 30000,
        retries: 1
      },
      {
        name: 'payment',
        url: process.env.PAYMENT_SERVICE_URL || 'http://localhost:3004',
        healthCheck: '/health',
        timeout: 30000,
        retries: 1
      },
      {
        name: 'notification',
        url: process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3005',
        healthCheck: '/health',
        timeout: 5000,
        retries: 3
      }
    ];

    serviceConfigs.forEach(service => {
      this.services.set(service.name, { ...service, healthy: false });
    });
  }

  async startHealthChecks(intervalMs: number = 30000): Promise<void> {
    await this.checkAllServices();
    
    this.healthCheckInterval = setInterval(async () => {
      await this.checkAllServices();
    }, intervalMs);
  }

  stopHealthChecks(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = null;
    }
  }

  private async checkAllServices(): Promise<void> {
    const checks = Array.from(this.services.values()).map(service =>
      this.checkServiceHealth(service)
    );
    
    await Promise.allSettled(checks);
  }

  private async checkServiceHealth(service: ServiceEndpoint): Promise<void> {
    try {
      const response = await axios.get(`${service.url}${service.healthCheck}`, {
        timeout: 5000,
        validateStatus: (status) => status === 200
      });
      
      service.healthy = true;
      service.lastHealthCheck = new Date();
      logger.info(`Service ${service.name} is healthy`);
    } catch (error) {
      service.healthy = false;
      service.lastHealthCheck = new Date();
      logger.warn(`Service ${service.name} health check failed:`, error.message);
    }
  }

  getService(name: string): ServiceEndpoint | undefined {
    return this.services.get(name);
  }

  getHealthyService(name: string): ServiceEndpoint | null {
    const service = this.services.get(name);
    if (!service) {
      logger.error(`Service ${name} not found in registry`);
      return null;
    }
    
    if (!service.healthy) {
      logger.warn(`Service ${name} is unhealthy`);
      return null;
    }
    
    return service;
  }

  getAllServices(): ServiceEndpoint[] {
    return Array.from(this.services.values());
  }

  getHealthStatus(): Record<string, any> {
    const status: Record<string, any> = {};
    
    this.services.forEach((service, name) => {
      status[name] = {
        healthy: service.healthy || false,
        lastCheck: service.lastHealthCheck || null,
        url: service.url
      };
    });
    
    return status;
  }

  isServiceHealthy(name: string): boolean {
    const service = this.services.get(name);
    return service?.healthy || false;
  }
}

export const serviceRegistry = new ServiceRegistry();