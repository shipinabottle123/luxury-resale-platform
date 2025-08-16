import { Job, queueManager } from '../queue/queueManager';
import { logger } from '../utils/logger';
import { metricsCollector } from '../utils/metrics';

export interface WorkerOptions {
  queueName: string;
  concurrency?: number;
  maxRetries?: number;
  timeout?: number;
}

export abstract class BaseWorker {
  protected queueName: string;
  protected concurrency: number;
  protected maxRetries: number;
  protected timeout: number;
  protected isRunning: boolean = false;
  protected processedJobs: number = 0;
  protected failedJobs: number = 0;
  protected startTime: Date | null = null;

  constructor(options: WorkerOptions) {
    this.queueName = options.queueName;
    this.concurrency = options.concurrency || 1;
    this.maxRetries = options.maxRetries || 3;
    this.timeout = options.timeout || 30000;
  }

  /**
   * Process job - must be implemented by subclass
   */
  abstract process(job: Job): Promise<void>;

  /**
   * Validate job data - can be overridden by subclass
   */
  protected validateJob(job: Job): boolean {
    return job && job.data && typeof job.data === 'object';
  }

  /**
   * Start the worker
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn(`Worker ${this.queueName} is already running`);
      return;
    }

    this.isRunning = true;
    this.startTime = new Date();
    
    logger.info(`Starting worker for queue: ${this.queueName}`, {
      concurrency: this.concurrency,
      maxRetries: this.maxRetries,
    });

    await queueManager.subscribe(
      this.queueName,
      this.handleJob.bind(this),
      { concurrency: this.concurrency }
    );

    // Track metrics
    metricsCollector.workerStarted(this.queueName);
  }

  /**
   * Stop the worker
   */
  async stop(): Promise<void> {
    if (!this.isRunning) {
      logger.warn(`Worker ${this.queueName} is not running`);
      return;
    }

    this.isRunning = false;
    
    logger.info(`Stopping worker for queue: ${this.queueName}`, {
      processedJobs: this.processedJobs,
      failedJobs: this.failedJobs,
    });

    // Track metrics
    metricsCollector.workerStopped(this.queueName);
  }

  /**
   * Handle incoming job
   */
  private async handleJob(job: Job): Promise<void> {
    const startTime = Date.now();
    
    try {
      // Validate job
      if (!this.validateJob(job)) {
        throw new Error('Invalid job data');
      }

      // Set timeout
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Job timeout')), this.timeout);
      });

      // Process job with timeout
      await Promise.race([
        this.process(job),
        timeoutPromise,
      ]);

      // Update metrics
      const duration = Date.now() - startTime;
      this.processedJobs++;
      
      metricsCollector.jobCompleted(this.queueName, duration);
      
      logger.info(`Job processed successfully`, {
        queue: this.queueName,
        jobId: job.id,
        duration,
      });
      
    } catch (error) {
      // Update metrics
      const duration = Date.now() - startTime;
      this.failedJobs++;
      
      metricsCollector.jobFailed(this.queueName, duration);
      
      logger.error(`Job processing failed`, {
        queue: this.queueName,
        jobId: job.id,
        error: error.message,
        duration,
      });
      
      throw error;
    }
  }

  /**
   * Get worker health status
   */
  async getHealth(): Promise<any> {
    const uptime = this.startTime 
      ? Date.now() - this.startTime.getTime() 
      : 0;

    const queueStats = await queueManager.getQueueStats(this.queueName);
    
    return {
      healthy: this.isRunning,
      queue: this.queueName,
      running: this.isRunning,
      uptime,
      processedJobs: this.processedJobs,
      failedJobs: this.failedJobs,
      successRate: this.processedJobs > 0 
        ? ((this.processedJobs - this.failedJobs) / this.processedJobs * 100).toFixed(2) + '%'
        : '0%',
      queueStats,
    };
  }

  /**
   * Pause processing (keeps connection)
   */
  async pause(): Promise<void> {
    if (!this.isRunning) return;
    
    logger.info(`Pausing worker for queue: ${this.queueName}`);
    this.isRunning = false;
  }

  /**
   * Resume processing
   */
  async resume(): Promise<void> {
    if (this.isRunning) return;
    
    logger.info(`Resuming worker for queue: ${this.queueName}`);
    this.isRunning = true;
  }

  /**
   * Wait for current jobs to complete
   */
  async waitForCompletion(timeoutMs: number = 30000): Promise<void> {
    const startTime = Date.now();
    
    while (this.isRunning && (Date.now() - startTime) < timeoutMs) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  /**
   * Get worker statistics
   */
  getStats(): any {
    return {
      queue: this.queueName,
      concurrency: this.concurrency,
      processedJobs: this.processedJobs,
      failedJobs: this.failedJobs,
      successRate: this.processedJobs > 0 
        ? ((this.processedJobs - this.failedJobs) / this.processedJobs * 100).toFixed(2) + '%'
        : '0%',
      uptime: this.startTime 
        ? Math.floor((Date.now() - this.startTime.getTime()) / 1000) + 's'
        : '0s',
    };
  }

  /**
   * Reset statistics
   */
  resetStats(): void {
    this.processedJobs = 0;
    this.failedJobs = 0;
    this.startTime = new Date();
  }

  /**
   * Log helper for consistent formatting
   */
  protected log(level: string, message: string, meta?: any): void {
    const logMeta = {
      worker: this.queueName,
      ...meta,
    };

    switch (level) {
      case 'info':
        logger.info(message, logMeta);
        break;
      case 'warn':
        logger.warn(message, logMeta);
        break;
      case 'error':
        logger.error(message, logMeta);
        break;
      default:
        logger.debug(message, logMeta);
    }
  }
}