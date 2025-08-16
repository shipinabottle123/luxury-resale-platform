import * as cron from 'node-cron';
import { queueManager } from '../queue/queueManager';
import { logger } from '../utils/logger';
import { metricsCollector } from '../utils/metrics';

interface ScheduledJob {
  name: string;
  schedule: string;
  queue: string;
  data: any;
  enabled: boolean;
  lastRun?: Date;
  nextRun?: Date;
  task?: cron.ScheduledTask;
}

export class CronScheduler {
  private jobs: Map<string, ScheduledJob> = new Map();
  private isRunning: boolean = false;

  constructor() {
    this.registerDefaultJobs();
  }

  /**
   * Register default scheduled jobs
   */
  private registerDefaultJobs(): void {
    const defaultJobs: ScheduledJob[] = [
      {
        name: 'daily-price-check',
        schedule: '0 2 * * *', // 2 AM daily
        queue: 'scraper.process',
        data: {
          type: 'price-update',
          platforms: ['all'],
          priority: 'low',
        },
        enabled: true,
      },
      {
        name: 'hourly-new-arrivals',
        schedule: '0 * * * *', // Every hour
        queue: 'scraper.process',
        data: {
          type: 'new-arrivals',
          platforms: ['vestiaire', 'therealreal', 'fashionphile'],
          priority: 'medium',
        },
        enabled: true,
      },
      {
        name: 'weekly-recommendations',
        schedule: '0 10 * * 1', // Monday 10 AM
        queue: 'email.batch',
        data: {
          type: 'weekly-recommendations',
          template: 'newsletter',
        },
        enabled: true,
      },
      {
        name: 'daily-analytics',
        schedule: '0 0 * * *', // Midnight daily
        queue: 'analytics.process',
        data: {
          type: 'daily-report',
        },
        enabled: true,
      },
      {
        name: 'cleanup-old-searches',
        schedule: '0 3 * * *', // 3 AM daily
        queue: 'maintenance.cleanup',
        data: {
          type: 'search-cleanup',
          olderThan: 30, // days
        },
        enabled: true,
      },
      {
        name: 'index-optimization',
        schedule: '0 4 * * 0', // Sunday 4 AM
        queue: 'search.optimize',
        data: {
          type: 'reindex',
          indices: ['listings', 'products'],
        },
        enabled: true,
      },
      {
        name: 'backup-database',
        schedule: '0 1 * * *', // 1 AM daily
        queue: 'maintenance.backup',
        data: {
          type: 'database-backup',
          databases: ['postgres', 'mongodb'],
        },
        enabled: process.env.NODE_ENV === 'production',
      },
      {
        name: 'price-alerts',
        schedule: '*/30 * * * *', // Every 30 minutes
        queue: 'notification.price-alert',
        data: {
          type: 'check-price-drops',
        },
        enabled: true,
      },
      {
        name: 'inventory-sync',
        schedule: '*/15 * * * *', // Every 15 minutes
        queue: 'scraper.process',
        data: {
          type: 'inventory-sync',
          platforms: ['stockx', 'ebay'], // APIs only
          priority: 'high',
        },
        enabled: true,
      },
      {
        name: 'health-check',
        schedule: '*/5 * * * *', // Every 5 minutes
        queue: 'monitoring.health',
        data: {
          type: 'system-health',
          services: ['all'],
        },
        enabled: true,
      },
    ];

    for (const job of defaultJobs) {
      this.jobs.set(job.name, job);
    }
  }

  /**
   * Start the scheduler
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('CronScheduler is already running');
      return;
    }

    logger.info('Starting CronScheduler');
    this.isRunning = true;

    for (const [name, job] of this.jobs) {
      if (job.enabled) {
        this.scheduleJob(job);
      }
    }

    logger.info(`CronScheduler started with ${this.jobs.size} jobs`);
  }

  /**
   * Schedule a single job
   */
  private scheduleJob(job: ScheduledJob): void {
    if (!cron.validate(job.schedule)) {
      logger.error(`Invalid cron expression for job ${job.name}: ${job.schedule}`);
      return;
    }

    const task = cron.schedule(
      job.schedule,
      async () => {
        await this.executeJob(job);
      },
      {
        scheduled: true,
        timezone: process.env.TZ || 'America/New_York',
      }
    );

    job.task = task;
    job.nextRun = this.getNextRunTime(job.schedule);

    logger.info(`Scheduled job: ${job.name} (${job.schedule})`);
  }

  /**
   * Execute a scheduled job
   */
  private async executeJob(job: ScheduledJob): Promise<void> {
    const startTime = Date.now();
    
    try {
      logger.info(`Executing scheduled job: ${job.name}`);
      
      await queueManager.publish(job.queue, {
        ...job.data,
        scheduledJob: job.name,
        scheduledAt: new Date(),
      });

      job.lastRun = new Date();
      job.nextRun = this.getNextRunTime(job.schedule);

      const duration = Date.now() - startTime;
      metricsCollector.jobCompleted(`scheduled.${job.name}`, duration);
      
      logger.info(`Scheduled job completed: ${job.name}`, {
        duration,
        nextRun: job.nextRun,
      });
    } catch (error) {
      const duration = Date.now() - startTime;
      metricsCollector.jobFailed(`scheduled.${job.name}`, duration);
      
      logger.error(`Scheduled job failed: ${job.name}`, error);
    }
  }

  /**
   * Calculate next run time for a cron expression
   */
  private getNextRunTime(schedule: string): Date {
    // This is a simplified implementation
    // In production, use a library like cron-parser
    const now = new Date();
    const parts = schedule.split(' ');
    
    // Simple logic for common patterns
    if (schedule === '0 * * * *') {
      // Every hour
      const next = new Date(now);
      next.setHours(next.getHours() + 1);
      next.setMinutes(0);
      next.setSeconds(0);
      return next;
    } else if (schedule.startsWith('*/')) {
      // Interval pattern
      const interval = parseInt(parts[0].substring(2));
      const next = new Date(now);
      next.setMinutes(next.getMinutes() + interval);
      return next;
    } else {
      // Default to 24 hours from now
      const next = new Date(now);
      next.setDate(next.getDate() + 1);
      return next;
    }
  }

  /**
   * Stop the scheduler
   */
  async stop(): Promise<void> {
    if (!this.isRunning) {
      logger.warn('CronScheduler is not running');
      return;
    }

    logger.info('Stopping CronScheduler');

    for (const job of this.jobs.values()) {
      if (job.task) {
        job.task.stop();
      }
    }

    this.isRunning = false;
    logger.info('CronScheduler stopped');
  }

  /**
   * Add a new scheduled job
   */
  addJob(job: ScheduledJob): void {
    if (this.jobs.has(job.name)) {
      throw new Error(`Job already exists: ${job.name}`);
    }

    this.jobs.set(job.name, job);
    
    if (this.isRunning && job.enabled) {
      this.scheduleJob(job);
    }

    logger.info(`Added scheduled job: ${job.name}`);
  }

  /**
   * Remove a scheduled job
   */
  removeJob(name: string): void {
    const job = this.jobs.get(name);
    if (!job) {
      throw new Error(`Job not found: ${name}`);
    }

    if (job.task) {
      job.task.stop();
    }

    this.jobs.delete(name);
    logger.info(`Removed scheduled job: ${name}`);
  }

  /**
   * Enable a scheduled job
   */
  enableJob(name: string): void {
    const job = this.jobs.get(name);
    if (!job) {
      throw new Error(`Job not found: ${name}`);
    }

    job.enabled = true;
    
    if (this.isRunning && !job.task) {
      this.scheduleJob(job);
    }

    logger.info(`Enabled scheduled job: ${name}`);
  }

  /**
   * Disable a scheduled job
   */
  disableJob(name: string): void {
    const job = this.jobs.get(name);
    if (!job) {
      throw new Error(`Job not found: ${name}`);
    }

    job.enabled = false;
    
    if (job.task) {
      job.task.stop();
      job.task = undefined;
    }

    logger.info(`Disabled scheduled job: ${name}`);
  }

  /**
   * Manually trigger a scheduled job
   */
  async triggerJob(name: string): Promise<void> {
    const job = this.jobs.get(name);
    if (!job) {
      throw new Error(`Job not found: ${name}`);
    }

    await this.executeJob(job);
  }

  /**
   * Get all scheduled jobs
   */
  getJobs(): ScheduledJob[] {
    return Array.from(this.jobs.values());
  }

  /**
   * Get job by name
   */
  getJob(name: string): ScheduledJob | undefined {
    return this.jobs.get(name);
  }

  /**
   * Get job status
   */
  getJobStatus(name: string): any {
    const job = this.jobs.get(name);
    if (!job) {
      throw new Error(`Job not found: ${name}`);
    }

    return {
      name: job.name,
      schedule: job.schedule,
      enabled: job.enabled,
      running: job.task?.running || false,
      lastRun: job.lastRun,
      nextRun: job.nextRun,
      queue: job.queue,
    };
  }

  /**
   * Get all job statuses
   */
  getAllJobStatuses(): any[] {
    return Array.from(this.jobs.keys()).map(name => this.getJobStatus(name));
  }

  /**
   * Update job schedule
   */
  updateJobSchedule(name: string, newSchedule: string): void {
    const job = this.jobs.get(name);
    if (!job) {
      throw new Error(`Job not found: ${name}`);
    }

    if (!cron.validate(newSchedule)) {
      throw new Error(`Invalid cron expression: ${newSchedule}`);
    }

    // Stop existing task
    if (job.task) {
      job.task.stop();
    }

    // Update schedule
    job.schedule = newSchedule;

    // Reschedule if running and enabled
    if (this.isRunning && job.enabled) {
      this.scheduleJob(job);
    }

    logger.info(`Updated schedule for job ${name}: ${newSchedule}`);
  }

  /**
   * Update job data
   */
  updateJobData(name: string, newData: any): void {
    const job = this.jobs.get(name);
    if (!job) {
      throw new Error(`Job not found: ${name}`);
    }

    job.data = newData;
    logger.info(`Updated data for job: ${name}`);
  }
}

// Singleton instance
export const cronScheduler = new CronScheduler();