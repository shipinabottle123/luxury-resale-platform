import { Queue, Worker, QueueEvents } from 'bullmq';
import { config } from '../config';
import { NotificationService } from '../services/notification.service';
import { logger } from '../utils/logger';
import { NotificationQueueJob } from '../interfaces/notification.interface';
import Redis from 'ioredis';

export class NotificationQueue {
  private queue: Queue;
  private worker: Worker;
  private queueEvents: QueueEvents;
  private notificationService: NotificationService;
  private connection: Redis;

  constructor() {
    this.connection = new Redis(config.redis.url, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });

    this.queue = new Queue('notifications', {
      connection: this.connection,
      defaultJobOptions: {
        attempts: config.queue.maxRetries,
        backoff: {
          type: 'exponential',
          delay: config.queue.retryDelay,
        },
        removeOnComplete: {
          age: 24 * 3600, // Keep completed jobs for 24 hours
          count: 1000, // Keep last 1000 completed jobs
        },
        removeOnFail: {
          age: 7 * 24 * 3600, // Keep failed jobs for 7 days
        },
      },
    });

    this.queueEvents = new QueueEvents('notifications', {
      connection: this.connection,
    });

    this.notificationService = new NotificationService();
    this.setupWorker();
    this.setupEventListeners();
  }

  private setupWorker() {
    this.worker = new Worker(
      'notifications',
      async (job) => {
        const jobData = job.data as NotificationQueueJob;

        logger.info('Processing notification job', {
          jobId: job.id,
          type: jobData.type,
          notificationId: jobData.notificationId,
          attempt: job.attemptsMade,
        });

        try {
          switch (jobData.type) {
            case 'send':
              await this.notificationService.processNotification(jobData.notificationId);
              break;

            case 'retry':
              await this.notificationService.retryNotification(jobData.notificationId);
              break;

            case 'bulk':
              await this.notificationService.processBulkNotifications(jobData.data.notificationIds);
              break;

            default:
              throw new Error(`Unknown job type: ${jobData.type}`);
          }

          logger.info('Notification job completed', {
            jobId: job.id,
            notificationId: jobData.notificationId,
          });
        } catch (error) {
          logger.error('Notification job failed', {
            jobId: job.id,
            notificationId: jobData.notificationId,
            error,
          });
          throw error;
        }
      },
      {
        connection: this.connection,
        concurrency: config.queue.concurrency,
        limiter: {
          max: config.rateLimits.emailPerMinute,
          duration: 60000, // 1 minute
        },
      }
    );

    this.worker.on('error', (error) => {
      logger.error('Worker error', error);
    });
  }

  private setupEventListeners() {
    this.queueEvents.on('completed', ({ jobId, returnvalue }) => {
      logger.info('Job completed', { jobId, returnvalue });
    });

    this.queueEvents.on('failed', ({ jobId, failedReason }) => {
      logger.error('Job failed', { jobId, failedReason });
    });

    this.queueEvents.on('stalled', ({ jobId }) => {
      logger.warn('Job stalled', { jobId });
    });
  }

  async addNotificationJob(
    job: NotificationQueueJob,
    options?: {
      delay?: number;
      priority?: number;
    }
  ) {
    try {
      const queueJob = await this.queue.add(job.type, job, {
        delay: options?.delay || job.delay,
        priority: options?.priority || this.getPriorityValue(job.priority),
      });

      logger.info('Notification job added to queue', {
        jobId: queueJob.id,
        type: job.type,
        notificationId: job.notificationId,
      });

      return queueJob.id;
    } catch (error) {
      logger.error('Failed to add job to queue', error);
      throw error;
    }
  }

  async addBulkNotificationJobs(jobs: NotificationQueueJob[]) {
    try {
      const bulkJobs = jobs.map(job => ({
        name: job.type,
        data: job,
        opts: {
          delay: job.delay,
          priority: this.getPriorityValue(job.priority),
        },
      }));

      const results = await this.queue.addBulk(bulkJobs);

      logger.info('Bulk notification jobs added to queue', {
        count: results.length,
      });

      return results.map(job => job.id);
    } catch (error) {
      logger.error('Failed to add bulk jobs to queue', error);
      throw error;
    }
  }

  private getPriorityValue(priority: string): number {
    switch (priority) {
      case 'URGENT':
        return 1;
      case 'HIGH':
        return 2;
      case 'MEDIUM':
        return 3;
      case 'LOW':
        return 4;
      default:
        return 3;
    }
  }

  async getJobStatus(jobId: string) {
    try {
      const job = await this.queue.getJob(jobId);
      if (!job) {
        return null;
      }

      const state = await job.getState();
      return {
        id: job.id,
        state,
        progress: job.progress,
        attemptsMade: job.attemptsMade,
        data: job.data,
        createdAt: new Date(job.timestamp),
        processedAt: job.processedOn ? new Date(job.processedOn) : null,
        completedAt: job.finishedOn ? new Date(job.finishedOn) : null,
      };
    } catch (error) {
      logger.error('Failed to get job status', error);
      return null;
    }
  }

  async getQueueMetrics() {
    try {
      const [
        waiting,
        active,
        completed,
        failed,
        delayed,
        paused,
      ] = await Promise.all([
        this.queue.getWaitingCount(),
        this.queue.getActiveCount(),
        this.queue.getCompletedCount(),
        this.queue.getFailedCount(),
        this.queue.getDelayedCount(),
        this.queue.getPausedCount(),
      ]);

      return {
        waiting,
        active,
        completed,
        failed,
        delayed,
        paused,
        total: waiting + active + delayed,
      };
    } catch (error) {
      logger.error('Failed to get queue metrics', error);
      return null;
    }
  }

  async pauseQueue() {
    await this.queue.pause();
    logger.info('Notification queue paused');
  }

  async resumeQueue() {
    await this.queue.resume();
    logger.info('Notification queue resumed');
  }

  async cleanQueue(grace: number = 0) {
    const jobs = await this.queue.clean(grace, 100);
    logger.info(`Cleaned ${jobs.length} jobs from queue`);
    return jobs.length;
  }

  async shutdown() {
    await this.queueEvents.close();
    await this.worker.close();
    await this.queue.close();
    await this.connection.quit();
    logger.info('Notification queue shutdown complete');
  }
}