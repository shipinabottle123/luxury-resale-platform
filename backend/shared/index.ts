// AWS Clients and utilities
export * from './utils/aws-client';
export * from './utils/logger';

// Services
export * from './services/s3.service';
export * from './services/sqs.service';

// Types
export * from './types';

// Re-export commonly used instances
import { s3Service } from './services/s3.service';
import { scraperQueue, notificationQueue, analyticsQueue } from './services/sqs.service';
import awsClient from './utils/aws-client';

export {
  s3Service,
  scraperQueue,
  notificationQueue,
  analyticsQueue,
  awsClient,
};