import { BaseWorker } from '../workers/baseWorker';
import { EmailWorker, BatchEmailWorker } from '../workers/emailWorker';
import { SearchIndexWorker, SearchUpdateWorker, SearchDeleteWorker } from '../workers/searchIndexWorker';
import { ScraperWorker } from '../workers/scraperWorker';
import { PaymentWorker } from '../workers/paymentWorker';
import { NotificationWorker } from '../workers/notificationWorker';
import { logger } from '../utils/logger';
import { metricsCollector } from '../utils/metrics';

interface WorkerHealth {
  healthy: boolean;
  queue: string;
  running: boolean;
  uptime: number;
  processedJobs: number;
  failedJobs: number;
  successRate: string;
  queueStats?: any;
  lastChecked?: Date;
}

export class WorkerManager {
  private workers: Map<string, BaseWorker> = new Map();
  private healthChecks: Map<string, NodeJS.Timeout> = new Map();
  private isShuttingDown: boolean = false;
  private healthCheckInterval: number = 30000; // 30 seconds

  /**
   * Initialize all workers
   */
  async startAll(): Promise<void> {
    logger.info('Starting WorkerManager - initializing all workers');

    const workerInstances = [
      new EmailWorker(),
      new BatchEmailWorker(),
      new SearchIndexWorker(),
      new SearchUpdateWorker(),
      new SearchDeleteWorker(),
      new ScraperWorker(),
      new PaymentWorker(),
      new NotificationWorker(),
    ];

    for (const worker of workerInstances) {
      try {
        await this.registerWorker(worker);
      } catch (error) {
        logger.error(`Failed to start worker ${worker['queueName']}:`, error);
        if (process.env.NODE_ENV === 'production') {
          throw error;
        }
      }
    }

    logger.info(`WorkerManager started with ${this.workers.size} workers`);
    
    // Update metrics
    metricsCollector.updateMemoryUsage();
  }

  /**
   * Register and start a worker
   */
  private async registerWorker(worker: BaseWorker): Promise<void> {
    const queueName = worker['queueName'];
    
    if (this.workers.has(queueName)) {
      throw new Error(`Worker already registered for queue: ${queueName}`);
    }

    await worker.start();
    this.workers.set(queueName, worker);
    this.startHealthCheck(worker);
    
    logger.info(`Worker registered and started: ${queueName}`);
  }

  /**
   * Start health monitoring for a worker
   */
  private startHealthCheck(worker: BaseWorker): void {
    const queueName = worker['queueName'];
    
    const interval = setInterval(async () => {
      try {
        const health = await worker.getHealth();
        
        if (!health.healthy) {
          logger.warn(`Worker ${queueName} unhealthy:`, health);
          await this.restartWorker(worker);
        }
        
        // Update metrics
        metricsCollector.updateWorkerUptime(
          queueName,
          health.uptime / 1000
        );
        
      } catch (error) {
        logger.error(`Health check failed for ${queueName}:`, error);
      }
    }, this.healthCheckInterval);

    this.healthChecks.set(queueName, interval);
  }

  /**
   * Restart an unhealthy worker
   */
  private async restartWorker(worker: BaseWorker): Promise<void> {
    const queueName = worker['queueName'];
    
    try {
      logger.info(`Restarting worker: ${queueName}`);
      
      await worker.stop();
      await new Promise(resolve => setTimeout(resolve, 2000)); // Wait 2 seconds
      await worker.start();
      
      logger.info(`Worker restarted successfully: ${queueName}`);
    } catch (error) {
      logger.error(`Failed to restart worker ${queueName}:`, error);
      
      // Alert ops team in production
      if (process.env.NODE_ENV === 'production') {
        // TODO: Send alert to ops team
      }
    }
  }

  /**
   * Graceful shutdown
   */
  async shutdown(): Promise<void> {
    if (this.isShuttingDown) {
      logger.warn('WorkerManager is already shutting down');
      return;
    }

    this.isShuttingDown = true;
    logger.info('Starting graceful shutdown of WorkerManager');

    // Stop health checks
    for (const interval of this.healthChecks.values()) {
      clearInterval(interval);
    }
    this.healthChecks.clear();

    // Pause all workers
    const pausePromises = [];
    for (const worker of this.workers.values()) {
      pausePromises.push(worker.pause());
    }
    await Promise.all(pausePromises);

    logger.info('All workers paused, waiting for jobs to complete');

    // Wait for workers to finish current jobs (max 30 seconds)
    const completionPromises = Array.from(this.workers.values()).map(w => 
      w.waitForCompletion(30000)
    );
    
    try {
      await Promise.race([
        Promise.all(completionPromises),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Shutdown timeout')), 35000)
        )
      ]);
    } catch (error) {
      logger.warn('Some workers did not complete in time:', error);
    }

    // Stop all workers
    const stopPromises = [];
    for (const worker of this.workers.values()) {
      stopPromises.push(worker.stop());
    }
    await Promise.all(stopPromises);

    this.workers.clear();
    logger.info('WorkerManager shutdown complete');
  }

  /**
   * Get health status of all workers
   */
  async getHealthStatus(): Promise<Map<string, WorkerHealth>> {
    const healthStatus = new Map<string, WorkerHealth>();

    for (const [queueName, worker] of this.workers) {
      try {
        const health = await worker.getHealth();
        healthStatus.set(queueName, {
          ...health,
          lastChecked: new Date(),
        });
      } catch (error) {
        healthStatus.set(queueName, {
          healthy: false,
          queue: queueName,
          running: false,
          uptime: 0,
          processedJobs: 0,
          failedJobs: 0,
          successRate: '0%',
          lastChecked: new Date(),
        });
      }
    }

    return healthStatus;
  }

  /**
   * Get statistics for all workers
   */
  async getStatistics(): Promise<any> {
    const stats = {
      totalWorkers: this.workers.size,
      activeWorkers: 0,
      totalProcessed: 0,
      totalFailed: 0,
      workers: [] as any[],
    };

    for (const worker of this.workers.values()) {
      const workerStats = worker.getStats();
      stats.workers.push(workerStats);
      
      if (worker['isRunning']) {
        stats.activeWorkers++;
      }
      
      stats.totalProcessed += workerStats.processedJobs;
      stats.totalFailed += workerStats.failedJobs;
    }

    stats['overallSuccessRate'] = stats.totalProcessed > 0
      ? ((stats.totalProcessed - stats.totalFailed) / stats.totalProcessed * 100).toFixed(2) + '%'
      : '0%';

    return stats;
  }

  /**
   * Pause specific worker
   */
  async pauseWorker(queueName: string): Promise<void> {
    const worker = this.workers.get(queueName);
    if (!worker) {
      throw new Error(`Worker not found: ${queueName}`);
    }
    await worker.pause();
  }

  /**
   * Resume specific worker
   */
  async resumeWorker(queueName: string): Promise<void> {
    const worker = this.workers.get(queueName);
    if (!worker) {
      throw new Error(`Worker not found: ${queueName}`);
    }
    await worker.resume();
  }

  /**
   * Reset statistics for a specific worker
   */
  resetWorkerStats(queueName: string): void {
    const worker = this.workers.get(queueName);
    if (!worker) {
      throw new Error(`Worker not found: ${queueName}`);
    }
    worker.resetStats();
  }

  /**
   * Reset statistics for all workers
   */
  resetAllStats(): void {
    for (const worker of this.workers.values()) {
      worker.resetStats();
    }
  }

  /**
   * Get list of registered worker names
   */
  getWorkerNames(): string[] {
    return Array.from(this.workers.keys());
  }

  /**
   * Check if a worker is registered
   */
  hasWorker(queueName: string): boolean {
    return this.workers.has(queueName);
  }

  /**
   * Handle process signals for graceful shutdown
   */
  setupSignalHandlers(): void {
    const shutdownHandler = async (signal: string) => {
      logger.info(`Received ${signal}, initiating graceful shutdown`);
      
      try {
        await this.shutdown();
        process.exit(0);
      } catch (error) {
        logger.error('Error during shutdown:', error);
        process.exit(1);
      }
    };

    process.on('SIGTERM', () => shutdownHandler('SIGTERM'));
    process.on('SIGINT', () => shutdownHandler('SIGINT'));
    
    process.on('uncaughtException', (error) => {
      logger.error('Uncaught exception:', error);
      shutdownHandler('uncaughtException');
    });
    
    process.on('unhandledRejection', (reason, promise) => {
      logger.error('Unhandled rejection at:', promise, 'reason:', reason);
    });
  }
}

// Singleton instance
export const workerManager = new WorkerManager();