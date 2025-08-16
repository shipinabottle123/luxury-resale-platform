import dotenv from 'dotenv';

dotenv.config();

export const config = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '3002', 10),
  
  // Elasticsearch
  ELASTICSEARCH_URL: process.env.ELASTICSEARCH_URL || 'http://localhost:9200',
  ELASTICSEARCH_USERNAME: process.env.ELASTICSEARCH_USERNAME || '',
  ELASTICSEARCH_PASSWORD: process.env.ELASTICSEARCH_PASSWORD || '',
  
  // MongoDB
  MONGODB_URL: process.env.MONGODB_URL || 'mongodb://admin:admin_pass@localhost:27017/luxury_resale?authSource=admin',
  
  // Redis
  REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379',
  REDIS_HOST: process.env.REDIS_HOST || 'localhost',
  REDIS_PORT: parseInt(process.env.REDIS_PORT || '6379', 10),
  REDIS_PASSWORD: process.env.REDIS_PASSWORD || '',
  REDIS_CACHE_TTL: parseInt(process.env.REDIS_CACHE_TTL || '300', 10), // 5 minutes default
  
  // Search settings
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 100,
  SEARCH_TIMEOUT: 30000, // 30 seconds
  
  // Elasticsearch indices
  LISTINGS_INDEX: 'listings',
  PRICE_HISTORY_INDEX: 'price_history',
  
  // Feature flags
  ENABLE_VISUAL_SEARCH: process.env.ENABLE_VISUAL_SEARCH === 'true',
  ENABLE_RECOMMENDATIONS: process.env.ENABLE_RECOMMENDATIONS === 'true',
};