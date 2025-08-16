import { EventEmitter } from 'events';
import axios from 'axios';
import { logger } from '../utils/logger';

export interface ServiceInstance {
  id: string;
  url: string;
  healthy: boolean;
  weight: number;
  activeConnections: number;
  totalRequests: number;
  errorRate: number;
  responseTime: number[];
  lastHealthCheck?: Date;
}

export interface LoadBalancerStrategy {
  getNextInstance(instances: ServiceInstance[]): ServiceInstance | null;
  name: string;
}

class RoundRobinStrategy implements LoadBalancerStrategy {
  name = 'round-robin';
  private currentIndex: Map<string, number> = new Map();

  getNextInstance(instances: ServiceInstance[]): ServiceInstance | null {
    const healthyInstances = instances.filter(i => i.healthy);
    if (healthyInstances.length === 0) return null;

    const serviceName = instances[0]?.id.split('-')[0] || 'default';
    const index = (this.currentIndex.get(serviceName) || 0) % healthyInstances.length;
    this.currentIndex.set(serviceName, index + 1);

    return healthyInstances[index];
  }
}

class LeastConnectionsStrategy implements LoadBalancerStrategy {
  name = 'least-connections';

  getNextInstance(instances: ServiceInstance[]): ServiceInstance | null {
    const healthyInstances = instances.filter(i => i.healthy);
    if (healthyInstances.length === 0) return null;

    return healthyInstances.reduce((least, current) => 
      current.activeConnections < least.activeConnections ? current : least
    );
  }
}

class WeightedRoundRobinStrategy implements LoadBalancerStrategy {
  name = 'weighted-round-robin';
  private weightedInstances: Map<string, ServiceInstance[]> = new Map();
  private currentIndex: Map<string, number> = new Map();

  getNextInstance(instances: ServiceInstance[]): ServiceInstance | null {
    const healthyInstances = instances.filter(i => i.healthy);
    if (healthyInstances.length === 0) return null;

    const serviceName = instances[0]?.id.split('-')[0] || 'default';
    
    // Build weighted array if not exists or changed
    if (!this.weightedInstances.has(serviceName)) {
      const weighted: ServiceInstance[] = [];
      healthyInstances.forEach(instance => {
        for (let i = 0; i < instance.weight; i++) {
          weighted.push(instance);
        }
      });
      this.weightedInstances.set(serviceName, weighted);
    }

    const weighted = this.weightedInstances.get(serviceName)!;
    const index = (this.currentIndex.get(serviceName) || 0) % weighted.length;
    this.currentIndex.set(serviceName, index + 1);

    return weighted[index];
  }
}

class ResponseTimeStrategy implements LoadBalancerStrategy {
  name = 'response-time';

  getNextInstance(instances: ServiceInstance[]): ServiceInstance | null {
    const healthyInstances = instances.filter(i => i.healthy);
    if (healthyInstances.length === 0) return null;

    // Calculate average response time
    const instancesWithAvg = healthyInstances.map(instance => ({
      instance,
      avgResponseTime: instance.responseTime.length > 0
        ? instance.responseTime.reduce((a, b) => a + b, 0) / instance.responseTime.length
        : 0
    }));

    // Sort by average response time and return fastest
    instancesWithAvg.sort((a, b) => a.avgResponseTime - b.avgResponseTime);
    return instancesWithAvg[0].instance;
  }
}

export class LoadBalancer extends EventEmitter {
  private instances: Map<string, ServiceInstance[]> = new Map();
  private strategies: Map<string, LoadBalancerStrategy> = new Map();
  private currentStrategy: LoadBalancerStrategy;
  private healthCheckInterval: NodeJS.Timer | null = null;
  private metricsInterval: NodeJS.Timer | null = null;

  constructor(strategyName: string = 'round-robin') {
    super();
    
    // Register strategies
    this.strategies.set('round-robin', new RoundRobinStrategy());
    this.strategies.set('least-connections', new LeastConnectionsStrategy());
    this.strategies.set('weighted-round-robin', new WeightedRoundRobinStrategy());
    this.strategies.set('response-time', new ResponseTimeStrategy());

    this.currentStrategy = this.strategies.get(strategyName) || new RoundRobinStrategy();
  }

  /**
   * Register service instances
   */
  registerInstances(serviceName: string, instances: ServiceInstance[]) {
    this.instances.set(serviceName, instances);
    logger.info(`Registered ${instances.length} instances for ${serviceName}`);
  }

  /**
   * Add a new instance to a service
   */
  addInstance(serviceName: string, instance: ServiceInstance) {
    const instances = this.instances.get(serviceName) || [];
    instances.push(instance);
    this.instances.set(serviceName, instances);
    
    this.emit('instance-added', { service: serviceName, instance });
  }

  /**
   * Remove an instance from a service
   */
  removeInstance(serviceName: string, instanceId: string) {
    const instances = this.instances.get(serviceName) || [];
    const filtered = instances.filter(i => i.id !== instanceId);
    this.instances.set(serviceName, filtered);
    
    this.emit('instance-removed', { service: serviceName, instanceId });
  }

  /**
   * Get next available instance for a service
   */
  getNextInstance(serviceName: string): ServiceInstance | null {
    const instances = this.instances.get(serviceName);
    if (!instances || instances.length === 0) {
      logger.warn(`No instances registered for ${serviceName}`);
      return null;
    }

    const instance = this.currentStrategy.getNextInstance(instances);
    
    if (instance) {
      instance.activeConnections++;
      instance.totalRequests++;
    }

    return instance;
  }

  /**
   * Release connection from instance
   */
  releaseConnection(instance: ServiceInstance, responseTime: number) {
    instance.activeConnections = Math.max(0, instance.activeConnections - 1);
    
    // Track response time (keep last 100)
    instance.responseTime.push(responseTime);
    if (instance.responseTime.length > 100) {
      instance.responseTime.shift();
    }

    // Calculate error rate
    this.updateErrorRate(instance);
  }

  /**
   * Mark request as failed
   */
  markRequestFailed(instance: ServiceInstance) {
    instance.activeConnections = Math.max(0, instance.activeConnections - 1);
    instance.errorRate = Math.min(1, instance.errorRate + 0.01);
    
    // Mark unhealthy if error rate too high
    if (instance.errorRate > 0.5) {
      instance.healthy = false;
      logger.warn(`Instance ${instance.id} marked unhealthy due to high error rate`);
      this.emit('instance-unhealthy', instance);
    }
  }

  /**
   * Update error rate based on recent performance
   */
  private updateErrorRate(instance: ServiceInstance) {
    // Decay error rate over time
    instance.errorRate = Math.max(0, instance.errorRate * 0.99);
  }

  /**
   * Start health checking for all instances
   */
  startHealthChecks(intervalMs: number = 10000) {
    this.healthCheckInterval = setInterval(async () => {
      await this.checkAllInstances();
    }, intervalMs);

    // Initial check
    this.checkAllInstances();
  }

  /**
   * Stop health checks
   */
  stopHealthChecks() {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = null;
    }
  }

  /**
   * Check health of all instances
   */
  private async checkAllInstances() {
    for (const [serviceName, instances] of this.instances) {
      for (const instance of instances) {
        await this.checkInstanceHealth(instance, serviceName);
      }
    }
  }

  /**
   * Check health of single instance
   */
  private async checkInstanceHealth(instance: ServiceInstance, serviceName: string) {
    try {
      const startTime = Date.now();
      const response = await axios.get(`${instance.url}/health`, {
        timeout: 5000,
        validateStatus: (status) => status === 200
      });

      const responseTime = Date.now() - startTime;
      
      if (!instance.healthy) {
        logger.info(`Instance ${instance.id} is now healthy`);
        this.emit('instance-healthy', instance);
      }

      instance.healthy = true;
      instance.lastHealthCheck = new Date();
      instance.responseTime.push(responseTime);
      
      // Reset error rate on successful health check
      instance.errorRate = Math.max(0, instance.errorRate * 0.9);
      
    } catch (error) {
      if (instance.healthy) {
        logger.warn(`Instance ${instance.id} health check failed`);
        this.emit('instance-unhealthy', instance);
      }
      
      instance.healthy = false;
      instance.lastHealthCheck = new Date();
      instance.errorRate = Math.min(1, instance.errorRate + 0.1);
    }
  }

  /**
   * Change load balancing strategy
   */
  setStrategy(strategyName: string) {
    const strategy = this.strategies.get(strategyName);
    if (!strategy) {
      throw new Error(`Unknown strategy: ${strategyName}`);
    }

    this.currentStrategy = strategy;
    logger.info(`Load balancer strategy changed to: ${strategyName}`);
    this.emit('strategy-changed', strategyName);
  }

  /**
   * Get current metrics for all instances
   */
  getMetrics(): Record<string, any> {
    const metrics: Record<string, any> = {
      strategy: this.currentStrategy.name,
      services: {}
    };

    for (const [serviceName, instances] of this.instances) {
      const healthyCount = instances.filter(i => i.healthy).length;
      const totalConnections = instances.reduce((sum, i) => sum + i.activeConnections, 0);
      const totalRequests = instances.reduce((sum, i) => sum + i.totalRequests, 0);
      
      metrics.services[serviceName] = {
        totalInstances: instances.length,
        healthyInstances: healthyCount,
        activeConnections: totalConnections,
        totalRequests: totalRequests,
        instances: instances.map(i => ({
          id: i.id,
          healthy: i.healthy,
          activeConnections: i.activeConnections,
          totalRequests: i.totalRequests,
          errorRate: (i.errorRate * 100).toFixed(2) + '%',
          avgResponseTime: i.responseTime.length > 0
            ? Math.round(i.responseTime.reduce((a, b) => a + b, 0) / i.responseTime.length)
            : 0
        }))
      };
    }

    return metrics;
  }

  /**
   * Start collecting metrics
   */
  startMetricsCollection(intervalMs: number = 60000) {
    this.metricsInterval = setInterval(() => {
      const metrics = this.getMetrics();
      this.emit('metrics', metrics);
      
      // Log summary
      logger.info('Load balancer metrics', {
        strategy: metrics.strategy,
        services: Object.keys(metrics.services).map(service => ({
          name: service,
          healthy: metrics.services[service].healthyInstances,
          total: metrics.services[service].totalInstances
        }))
      });
    }, intervalMs);
  }

  /**
   * Stop metrics collection
   */
  stopMetricsCollection() {
    if (this.metricsInterval) {
      clearInterval(this.metricsInterval);
      this.metricsInterval = null;
    }
  }

  /**
   * Graceful shutdown
   */
  shutdown() {
    this.stopHealthChecks();
    this.stopMetricsCollection();
    this.removeAllListeners();
  }
}

// Export singleton instance
export const loadBalancer = new LoadBalancer();