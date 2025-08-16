import AWS from 'aws-sdk';
import { S3Client } from '@aws-sdk/client-s3';
import { SQSClient } from '@aws-sdk/client-sqs';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { SNSClient } from '@aws-sdk/client-sns';
import { SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { CloudWatchLogsClient } from '@aws-sdk/client-cloudwatch-logs';
import { LambdaClient } from '@aws-sdk/client-lambda';

// Configuration for LocalStack in development
const isLocalStack = process.env.NODE_ENV === 'development' && process.env.USE_LOCALSTACK !== 'false';

const awsConfig = {
  region: process.env.AWS_REGION || 'us-east-1',
  ...(isLocalStack && {
    endpoint: process.env.LOCALSTACK_ENDPOINT || 'http://localhost:4566',
    credentials: {
      accessKeyId: 'test',
      secretAccessKey: 'test',
    },
    s3ForcePathStyle: true,
  }),
  ...(process.env.AWS_ACCESS_KEY_ID && !isLocalStack && {
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
    },
  }),
};

// AWS SDK v3 Clients
export const s3Client = new S3Client(awsConfig);
export const sqsClient = new SQSClient(awsConfig);
export const dynamoClient = new DynamoDBClient(awsConfig);
export const snsClient = new SNSClient(awsConfig);
export const secretsClient = new SecretsManagerClient(awsConfig);
export const cloudWatchClient = new CloudWatchLogsClient(awsConfig);
export const lambdaClient = new LambdaClient(awsConfig);

// AWS SDK v2 Clients (for services not yet migrated to v3)
AWS.config.update({
  region: awsConfig.region,
  ...(isLocalStack && {
    endpoint: awsConfig.endpoint,
    accessKeyId: 'test',
    secretAccessKey: 'test',
    s3ForcePathStyle: true,
  }),
});

export const s3 = new AWS.S3();
export const sqs = new AWS.SQS();
export const dynamodb = new AWS.DynamoDB();
export const dynamodbDoc = new AWS.DynamoDB.DocumentClient();
export const sns = new AWS.SNS();
export const secretsManager = new AWS.SecretsManager();
export const cloudWatchLogs = new AWS.CloudWatchLogs();
export const lambda = new AWS.Lambda();

// Helper functions
export const getS3Url = (bucket: string, key: string): string => {
  if (isLocalStack) {
    return `http://localhost:4566/${bucket}/${key}`;
  }
  return `https://${bucket}.s3.${awsConfig.region}.amazonaws.com/${key}`;
};

export const getSQSQueueUrl = (queueName: string): string => {
  if (isLocalStack) {
    return `http://localhost:4566/000000000000/${queueName}`;
  }
  return `https://sqs.${awsConfig.region}.amazonaws.com/${process.env.AWS_ACCOUNT_ID}/${queueName}`;
};

// Configuration constants
export const AWS_BUCKETS = {
  IMAGES: 'luxury-resale-images',
  SCRAPED_DATA: 'luxury-resale-scraped-data',
  BACKUPS: 'luxury-resale-backups',
  EXPORTS: 'luxury-resale-exports',
} as const;

export const AWS_QUEUES = {
  SCRAPER: 'luxury-scraper-queue',
  NOTIFICATION: 'luxury-notification-queue',
  ANALYTICS: 'luxury-analytics-queue',
  SCRAPER_DLQ: 'luxury-scraper-dlq',
  NOTIFICATION_DLQ: 'luxury-notification-dlq',
} as const;

export const AWS_TABLES = {
  SCRAPING_STATE: 'luxury-scraping-state',
  USER_SESSIONS: 'luxury-user-sessions',
} as const;

export const AWS_TOPICS = {
  PRICE_DROPS: 'luxury-price-drops',
  NEW_LISTINGS: 'luxury-new-listings',
  SYSTEM_ALERTS: 'luxury-system-alerts',
} as const;

export const AWS_SECRETS = {
  STRIPE_API_KEY: 'luxury/stripe/api-key',
  PAYPAL_CREDENTIALS: 'luxury/paypal/credentials',
  JWT_SECRET: 'luxury/jwt/secret',
} as const;

export const AWS_LOG_GROUPS = {
  API_GATEWAY: '/luxury/api-gateway',
  PAYMENT_SERVICE: '/luxury/payment-service',
  NOTIFICATION_SERVICE: '/luxury/notification-service',
  SCRAPER_SERVICE: '/luxury/scraper-service',
} as const;

// Utility to check LocalStack health
export async function checkLocalStackHealth(): Promise<boolean> {
  if (!isLocalStack) {
    return true;
  }

  try {
    const response = await fetch('http://localhost:4566/_localstack/health');
    const data = await response.json();
    return data.services && Object.keys(data.services).length > 0;
  } catch (error) {
    console.error('LocalStack health check failed:', error);
    return false;
  }
}

export default {
  s3Client,
  sqsClient,
  dynamoClient,
  snsClient,
  secretsClient,
  cloudWatchClient,
  lambdaClient,
  s3,
  sqs,
  dynamodb,
  dynamodbDoc,
  sns,
  secretsManager,
  cloudWatchLogs,
  lambda,
  getS3Url,
  getSQSQueueUrl,
  AWS_BUCKETS,
  AWS_QUEUES,
  AWS_TABLES,
  AWS_TOPICS,
  AWS_SECRETS,
  AWS_LOG_GROUPS,
  checkLocalStackHealth,
  isLocalStack,
};