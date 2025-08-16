import dotenv from 'dotenv';

dotenv.config();

export const config = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  
  // RabbitMQ
  RABBITMQ_URL: process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672',
  
  // Redis
  REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379',
  
  // Elasticsearch
  ELASTICSEARCH_URL: process.env.ELASTICSEARCH_NODE || 'http://localhost:9200',
  ELASTICSEARCH_USERNAME: process.env.ELASTICSEARCH_USERNAME || 'elastic',
  ELASTICSEARCH_PASSWORD: process.env.ELASTICSEARCH_PASSWORD || 'elastic_pass',
  
  // MongoDB
  MONGODB_URL: process.env.MONGODB_URI || 'mongodb://admin:admin_pass@localhost:27017/luxury_catalog?authSource=admin',
  
  // Email
  SMTP_HOST: process.env.SMTP_HOST || 'smtp.gmail.com',
  SMTP_PORT: parseInt(process.env.SMTP_PORT || '587', 10),
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  EMAIL_FROM: process.env.EMAIL_FROM || 'noreply@luxuryresale.com',
  
  // Worker Configuration
  WORKER_CONCURRENCY: parseInt(process.env.WORKER_CONCURRENCY || '5', 10),
  MAX_RETRIES: parseInt(process.env.MAX_RETRIES || '3', 10),
  
  // Service URLs
  AUTH_SERVICE_URL: process.env.AUTH_SERVICE_URL || 'http://localhost:3001',
  SEARCH_SERVICE_URL: process.env.SEARCH_SERVICE_URL || 'http://localhost:3002',
  NOTIFICATION_SERVICE_URL: process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3005',
  
  // Scraping
  SCRAPER_USER_AGENT: process.env.SCRAPER_USER_AGENT || 'Mozilla/5.0 (compatible; LuxuryResaleBot/1.0)',
  SCRAPER_DELAY_MS: parseInt(process.env.SCRAPER_DELAY_MS || '1000', 10),
  RESPECT_ROBOTS_TXT: process.env.RESPECT_ROBOTS_TXT === 'true',
};