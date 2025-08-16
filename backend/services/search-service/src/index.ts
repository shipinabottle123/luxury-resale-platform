import express, { Application } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { Client } from '@elastic/elasticsearch';
import { MongoClient } from 'mongodb';
import Redis from 'ioredis';
import { searchRouter } from './routes/search';
import { listingsRouter } from './routes/listings';
import { errorHandler } from './middleware/errorHandler';
import { logger } from './utils/logger';
import { config } from './config';
import { initializeElasticsearch } from './utils/elasticsearch';
import { IndexService } from './services/indexService';
import { SearchService } from './services/searchService';
import { SuggestionService } from './services/suggestionService';
import { CacheService } from './services/cacheService';

const app: Application = express();
const PORT = config.PORT || 3002;

// Initialize Elasticsearch client
export const elasticClient = new Client({
  node: config.ELASTICSEARCH_URL,
  auth: {
    username: config.ELASTICSEARCH_USERNAME,
    password: config.ELASTICSEARCH_PASSWORD,
  },
  maxRetries: 5,
  requestTimeout: 30000,
  sniffOnStart: true,
  sniffInterval: 60000,
  sniffOnConnectionFault: true,
});

// Initialize MongoDB client
export const mongoClient = new MongoClient(config.MONGODB_URL);
export const mongodb = mongoClient.db('luxury_resale');
export const listingsCollection = mongodb.collection('listings');

// Initialize Redis client
export const redisClient = new Redis({
  host: config.REDIS_HOST || 'localhost',
  port: config.REDIS_PORT || 6379,
  password: config.REDIS_PASSWORD,
  db: 0,
  retryStrategy: (times: number) => {
    const delay = Math.min(times * 50, 2000);
    return delay;
  },
});

// Initialize services
export const indexService = new IndexService(elasticClient, config.ENV);
export const searchService = new SearchService(elasticClient);
export const suggestionService = new SuggestionService(elasticClient);
export const cacheService = new CacheService(redisClient, 'search');

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api/v1/search', searchRouter);
app.use('/api/v1/listings', listingsRouter);

// Health check
app.get('/health', async (_req, res) => {
  try {
    const esHealth = await elasticClient.cluster.health();
    // Check MongoDB connection by attempting a ping
    let mongoStatus = 'disconnected';
    try {
      await mongoClient.db().admin().ping();
      mongoStatus = 'connected';
    } catch {
      mongoStatus = 'disconnected';
    }
    
    res.json({
      status: 'healthy',
      service: 'search-service',
      elasticsearch: esHealth.status,
      mongodb: mongoStatus,
    });
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      service: 'search-service',
      error: 'Failed to check service health',
    });
  }
});

// Error handling
app.use(errorHandler);

// Initialize services
const initializeServices = async () => {
  try {
    // Connect to MongoDB
    await mongoClient.connect();
    logger.info('Connected to MongoDB');
    
    // Connect to Redis
    await redisClient.ping();
    logger.info('Connected to Redis');
    
    // Initialize Elasticsearch indices
    await initializeElasticsearch(elasticClient);
    await indexService.initializeIndices();
    logger.info('Elasticsearch initialized');
    
    // Warm up cache with popular searches
    const popularQueries = ['gucci', 'louis vuitton', 'chanel', 'hermes', 'prada'];
    await cacheService.warmupCache(popularQueries);
    logger.info('Cache warmed up');
    
    // Start server
    app.listen(PORT, () => {
      logger.info(`Search Service running on port ${PORT}`);
      logger.info('Services initialized:', {
        elasticsearch: 'connected',
        mongodb: 'connected',
        redis: 'connected',
        cache: 'warmed up'
      });
    });
  } catch (error) {
    logger.error('Failed to initialize services:', error);
    process.exit(1);
  }
};

// Graceful shutdown
const gracefulShutdown = async () => {
  logger.info('Starting graceful shutdown...');
  await mongoClient.close();
  await elasticClient.close();
  await redisClient.quit();
  process.exit(0);
};

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

// Start the service
initializeServices();