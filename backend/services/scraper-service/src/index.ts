import express, { Application } from 'express';
import { MongoClient } from 'mongodb';
import { Client } from '@elastic/elasticsearch';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { scraperRouter } from './routes/scraper';
import { complianceRouter } from './routes/compliance';
import ebayRouter from './routes/ebay';
import stockxRouter from './routes/stockx';
import { errorHandler } from './middleware/errorHandler';
import { logger } from './utils/logger';
import { config } from './config';
import { ScraperOrchestrator } from './orchestrator';
import { SyncManager } from './integrations/syncManager';
import { InternalProduct } from './integrations/ebay';

const app: Application = express();
const PORT = config.PORT || 3003;

// Initialize MongoDB client
export const mongoClient = new MongoClient(config.MONGODB_URL);
export const mongodb = mongoClient.db('luxury_resale');
export const listingsCollection = mongodb.collection('listings');
export const scrapingJobsCollection = mongodb.collection('scraping_jobs');
export const complianceCollection = mongodb.collection('platform_compliance');

// Initialize Elasticsearch client
export const elasticClient = new Client({
  node: config.ELASTICSEARCH_URL,
});

// Initialize scraper orchestrator
export let scraperOrchestrator: ScraperOrchestrator;
export let syncManager: SyncManager;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'],
  credentials: true
}));
app.use(compression());

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100 // limit each IP to 100 requests per windowMs
});
app.use('/api/', limiter);

// Body parsing middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api/scraper', scraperRouter);
app.use('/api/compliance', complianceRouter);
app.use('/api/scraper/ebay', ebayRouter);
app.use('/api/scraper/stockx', stockxRouter);

// Health check
app.get('/health', async (_req, res) => {
  try {
    // Check MongoDB connection
    let mongoStatus = 'disconnected';
    try {
      await mongoClient.db().admin().ping();
      mongoStatus = 'connected';
    } catch {
      mongoStatus = 'disconnected';
    }
    const esHealth = await elasticClient.cluster.health();
    
    res.json({
      status: 'healthy',
      service: 'scraper-service',
      mongodb: mongoStatus,
      elasticsearch: esHealth.status,
      orchestrator: scraperOrchestrator ? 'initialized' : 'not initialized',
    });
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      service: 'scraper-service',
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
    
    // Initialize scraper orchestrator
    scraperOrchestrator = new ScraperOrchestrator();
    await scraperOrchestrator.initialize();
    logger.info('Scraper orchestrator initialized');
    
    // Initialize sync manager
    syncManager = SyncManager.getInstance();
    
    // Set up product processor to index products in Elasticsearch
    syncManager.setProductProcessor(async (products: InternalProduct[]) => {
      // Index products in Elasticsearch
      const operations = products.flatMap(product => [
        { index: { _index: 'listings', _id: product.id } },
        product
      ]);
      
      if (operations.length > 0) {
        const bulkResponse = await elasticClient.bulk({ operations });
        if (bulkResponse.errors) {
          logger.error('Failed to index some products:', bulkResponse.items.filter(item => item.index?.error));
        } else {
          logger.info(`Indexed ${products.length} products successfully`);
        }
      }
      
      // Also store in MongoDB for backup
      if (products.length > 0) {
        const bulkOps = products.map(product => ({
          updateOne: {
            filter: { id: product.id },
            update: { $set: product },
            upsert: true
          }
        }));
        
        await listingsCollection.bulkWrite(bulkOps);
        logger.info(`Stored ${products.length} products in MongoDB`);
      }
    });
    
    // Start sync jobs if enabled
    if (process.env.AUTO_START_SYNC === 'true') {
      await syncManager.startAll();
      logger.info('Auto-started sync jobs');
    }
    
    // Start server
    app.listen(PORT, () => {
      logger.info(`Scraper Service running on port ${PORT}`);
    });
  } catch (error) {
    logger.error('Failed to initialize services:', error);
    process.exit(1);
  }
};

// Graceful shutdown
const gracefulShutdown = async () => {
  logger.info('Starting graceful shutdown...');
  
  if (scraperOrchestrator) {
    await scraperOrchestrator.shutdown();
  }
  
  if (syncManager) {
    syncManager.stopAll();
  }
  
  await mongoClient.close();
  await elasticClient.close();
  process.exit(0);
};

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

// Start the service
initializeServices();