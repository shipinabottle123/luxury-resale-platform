import dotenv from 'dotenv';

dotenv.config();

export const config = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '3004', 10),
  
  // Database connections
  MONGODB_URL: process.env.MONGODB_URL || 'mongodb://admin:admin_pass@localhost:27017/luxury_resale?authSource=admin',
  ELASTICSEARCH_URL: process.env.ELASTICSEARCH_URL || 'http://localhost:9200',
  REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379',
  
  // Scraping settings
  MAX_CONCURRENT_SCRAPERS: parseInt(process.env.MAX_CONCURRENT_SCRAPERS || '3', 10),
  SCRAPER_TIMEOUT: parseInt(process.env.SCRAPER_TIMEOUT || '30000', 10),
  RETRY_ATTEMPTS: parseInt(process.env.RETRY_ATTEMPTS || '3', 10),
  RETRY_DELAY: parseInt(process.env.RETRY_DELAY || '5000', 10),
  
  // Rate limiting per platform (requests per minute)
  RATE_LIMITS: {
    VESTIAIRE_COLLECTIVE: 30,
    THE_REALREAL: 20,
    FASHIONPHILE: 25,
    REBAG: 20,
    STOCKX: 40, // Has API
    POSHMARK: 30,
    EBAY: 60, // Has API
    THREDUP: 25,
    WHAT_GOES_AROUND: 15,
  },
  
  // Proxy settings
  USE_PROXY: process.env.USE_PROXY === 'true',
  PROXY_URL: process.env.PROXY_URL || '',
  
  // Browser settings
  HEADLESS_BROWSER: process.env.HEADLESS_BROWSER !== 'false',
  
  // API Keys for platforms that provide them
  EBAY_APP_ID: process.env.EBAY_APP_ID || '',
  EBAY_CERT_ID: process.env.EBAY_CERT_ID || '',
  STOCKX_API_KEY: process.env.STOCKX_API_KEY || '',
  
  // Compliance settings
  RESPECT_ROBOTS_TXT: process.env.RESPECT_ROBOTS_TXT !== 'false',
  USER_AGENT_ROTATION: process.env.USER_AGENT_ROTATION !== 'false',
  
  // Storage
  S3_BUCKET: process.env.S3_BUCKET || 'luxury-resale-images',
  S3_ENDPOINT: process.env.S3_ENDPOINT || 'http://localhost:9000',
  S3_ACCESS_KEY: process.env.S3_ACCESS_KEY || 'minioadmin',
  S3_SECRET_KEY: process.env.S3_SECRET_KEY || 'minioadmin',
};