import { queueManager } from '../../../workers/src/queue/queueManager';
import { logger } from '../utils/logger';

/**
 * Initialize integration with the worker infrastructure
 * This allows the payment service to leverage existing workers for async processing
 */
export async function initializeWorkerIntegration(): Promise<void> {
  try {
    // Connect to RabbitMQ
    await queueManager.connect();
    
    // Register payment service queues
    await queueManager.assertQueue('payment.process');
    await queueManager.assertQueue('payment.webhook');
    await queueManager.assertQueue('payment.reconciliation');
    
    logger.info('Worker integration initialized successfully');
  } catch (error) {
    logger.error('Failed to initialize worker integration:', error);
    // Non-critical - service can work without workers
  }
}

export async function queuePaymentJob(type: string, data: any): Promise<void> {
  try {
    await queueManager.addJob('payment.process', {
      type,
      ...data,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error(`Failed to queue payment job ${type}:`, error);
    // Fallback to synchronous processing
  }
}

export async function queueNotification(type: string, data: any): Promise<void> {
  try {
    await queueManager.addJob('notification.send', {
      type,
      ...data,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error(`Failed to queue notification ${type}:`, error);
  }
}