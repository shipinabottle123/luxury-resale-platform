import amqp from 'amqplib';
import { EventEmitter } from 'events';
import { logger } from '../utils/logger';
import { config } from '../config';

export interface QueueOptions {
  durable?: boolean;
  maxRetries?: number;
  retryDelay?: number;
  priority?: number;
  ttl?: number;
}

export interface Job {
  id: string;
  queue: string;
  data: any;
  attempts: number;
  maxRetries: number;
  createdAt: Date;
  processedAt?: Date;
  completedAt?: Date;
  failedAt?: Date;
  error?: string;
}

export class QueueManager extends EventEmitter {
  private connection: amqp.Connection | null = null;
  private channels: Map<string, amqp.Channel> = new Map();
  private consumers: Map<string, amqp.ConsumeMessage> = new Map();
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectDelay = 5000;

  async connect(): Promise<void> {
    try {
      this.connection = await amqp.connect(config.RABBITMQ_URL);
      
      this.connection.on('error', (err) => {
        logger.error('RabbitMQ connection error:', err);
        this.handleConnectionError();
      });
      
      this.connection.on('close', () => {
        logger.warn('RabbitMQ connection closed');
        this.handleConnectionError();
      });
      
      logger.info('Connected to RabbitMQ');
      this.reconnectAttempts = 0;
      
      await this.setupQueues();
      
    } catch (error) {
      logger.error('Failed to connect to RabbitMQ:', error);
      await this.handleConnectionError();
    }
  }

  private async handleConnectionError(): Promise<void> {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      logger.error('Max reconnection attempts reached. Exiting...');
      process.exit(1);
    }

    this.reconnectAttempts++;
    logger.info(`Attempting to reconnect (${this.reconnectAttempts}/${this.maxReconnectAttempts})...`);
    
    await new Promise(resolve => setTimeout(resolve, this.reconnectDelay));
    await this.connect();
  }

  private async setupQueues(): Promise<void> {
    const queues = [
      { name: 'email.send', durable: true, maxRetries: 3 },
      { name: 'email.batch', durable: true, maxRetries: 3 },
      { name: 'scraper.process', durable: true, maxRetries: 5 },
      { name: 'scraper.schedule', durable: true, maxRetries: 3 },
      { name: 'payment.process', durable: true, maxRetries: 2 },
      { name: 'payment.refund', durable: true, maxRetries: 3 },
      { name: 'search.index', durable: true, maxRetries: 3 },
      { name: 'search.update', durable: true, maxRetries: 3 },
      { name: 'search.delete', durable: true, maxRetries: 3 },
      { name: 'notification.push', durable: true, maxRetries: 3 },
      { name: 'notification.sms', durable: true, maxRetries: 2 },
      { name: 'analytics.track', durable: true, maxRetries: 5 },
      { name: 'cleanup.old-data', durable: true, maxRetries: 3 },
    ];

    for (const queue of queues) {
      await this.createQueue(queue.name, {
        durable: queue.durable,
        maxRetries: queue.maxRetries,
      });
    }

    // Setup dead letter exchange
    await this.setupDeadLetterExchange();
  }

  private async createQueue(
    queueName: string,
    options: QueueOptions = {}
  ): Promise<void> {
    if (!this.connection) {
      throw new Error('No RabbitMQ connection');
    }

    const channel = await this.connection.createChannel();
    
    // Set prefetch for fair dispatch
    await channel.prefetch(1);
    
    // Assert queue with options
    await channel.assertQueue(queueName, {
      durable: options.durable !== false,
      arguments: {
        'x-max-retries': options.maxRetries || config.MAX_RETRIES,
        'x-message-ttl': options.ttl || 86400000, // 24 hours default
        'x-dead-letter-exchange': 'dlx',
        'x-dead-letter-routing-key': `${queueName}.dead`,
      },
    });
    
    this.channels.set(queueName, channel);
    logger.info(`Queue created: ${queueName}`);
  }

  private async setupDeadLetterExchange(): Promise<void> {
    if (!this.connection) return;

    const channel = await this.connection.createChannel();
    
    // Create dead letter exchange
    await channel.assertExchange('dlx', 'direct', { durable: true });
    
    // Create dead letter queues for each main queue
    for (const [queueName] of this.channels) {
      const dlqName = `${queueName}.dead`;
      
      await channel.assertQueue(dlqName, {
        durable: true,
        arguments: {
          'x-message-ttl': 604800000, // 7 days
        },
      });
      
      await channel.bindQueue(dlqName, 'dlx', dlqName);
      logger.info(`Dead letter queue created: ${dlqName}`);
    }
  }

  async publish(
    queueName: string,
    data: any,
    options: { priority?: number; delay?: number } = {}
  ): Promise<void> {
    const channel = this.channels.get(queueName);
    
    if (!channel) {
      throw new Error(`Queue ${queueName} not found`);
    }

    const job: Job = {
      id: this.generateJobId(),
      queue: queueName,
      data,
      attempts: 0,
      maxRetries: config.MAX_RETRIES,
      createdAt: new Date(),
    };

    const message = Buffer.from(JSON.stringify(job));
    
    const publishOptions: any = {
      persistent: true,
      timestamp: Date.now(),
      contentType: 'application/json',
    };

    if (options.priority) {
      publishOptions.priority = options.priority;
    }

    if (options.delay) {
      publishOptions.headers = {
        'x-delay': options.delay,
      };
    }

    const published = channel.sendToQueue(queueName, message, publishOptions);
    
    if (!published) {
      throw new Error(`Failed to publish to queue ${queueName}`);
    }

    logger.info(`Job published to ${queueName}:`, { jobId: job.id });
    this.emit('job.published', job);
  }

  async subscribe(
    queueName: string,
    handler: (job: Job) => Promise<void>,
    options: { concurrency?: number } = {}
  ): Promise<void> {
    const channel = this.channels.get(queueName);
    
    if (!channel) {
      throw new Error(`Queue ${queueName} not found`);
    }

    const concurrency = options.concurrency || config.WORKER_CONCURRENCY;
    await channel.prefetch(concurrency);

    await channel.consume(queueName, async (msg) => {
      if (!msg) return;

      const job = JSON.parse(msg.content.toString()) as Job;
      job.processedAt = new Date();
      job.attempts++;

      logger.info(`Processing job from ${queueName}:`, {
        jobId: job.id,
        attempt: job.attempts,
      });

      try {
        await handler(job);
        
        job.completedAt = new Date();
        channel.ack(msg);
        
        logger.info(`Job completed from ${queueName}:`, { jobId: job.id });
        this.emit(`job.completed.${queueName}`, job);
        
      } catch (error) {
        await this.handleJobError(channel, msg, job, error);
      }
    });

    logger.info(`Subscribed to queue ${queueName} with concurrency ${concurrency}`);
  }

  private async handleJobError(
    channel: amqp.Channel,
    msg: amqp.ConsumeMessage,
    job: Job,
    error: any
  ): Promise<void> {
    job.error = error.message || 'Unknown error';
    
    logger.error(`Job failed from ${job.queue}:`, {
      jobId: job.id,
      attempt: job.attempts,
      error: job.error,
    });

    if (job.attempts < job.maxRetries) {
      // Retry with exponential backoff
      const delay = Math.pow(2, job.attempts) * 1000;
      
      logger.info(`Retrying job ${job.id} after ${delay}ms`);
      
      // Requeue with delay
      setTimeout(() => {
        channel.nack(msg, false, true);
      }, delay);
      
      this.emit(`job.retry.${job.queue}`, job);
    } else {
      // Send to dead letter queue
      job.failedAt = new Date();
      channel.nack(msg, false, false);
      
      logger.error(`Job sent to DLQ from ${job.queue}:`, { jobId: job.id });
      this.emit(`job.failed.${job.queue}`, job);
    }
  }

  async getQueueStats(queueName: string): Promise<any> {
    const channel = this.channels.get(queueName);
    
    if (!channel) {
      throw new Error(`Queue ${queueName} not found`);
    }

    const queueInfo = await channel.checkQueue(queueName);
    const dlqInfo = await channel.checkQueue(`${queueName}.dead`);

    return {
      queue: queueName,
      messages: queueInfo.messageCount,
      consumers: queueInfo.consumerCount,
      deadLetterMessages: dlqInfo.messageCount,
    };
  }

  async getAllQueueStats(): Promise<any[]> {
    const stats = [];
    
    for (const [queueName] of this.channels) {
      try {
        const queueStats = await this.getQueueStats(queueName);
        stats.push(queueStats);
      } catch (error) {
        logger.error(`Failed to get stats for ${queueName}:`, error);
      }
    }
    
    return stats;
  }

  async purgeQueue(queueName: string): Promise<void> {
    const channel = this.channels.get(queueName);
    
    if (!channel) {
      throw new Error(`Queue ${queueName} not found`);
    }

    await channel.purgeQueue(queueName);
    logger.info(`Queue purged: ${queueName}`);
  }

  private generateJobId(): string {
    return `job_${Date.now()}_${Math.random().toString(36).substring(7)}`;
  }

  async disconnect(): Promise<void> {
    for (const [name, channel] of this.channels) {
      await channel.close();
      logger.info(`Channel closed: ${name}`);
    }

    if (this.connection) {
      await this.connection.close();
      logger.info('RabbitMQ connection closed');
    }
  }
}

export const queueManager = new QueueManager();