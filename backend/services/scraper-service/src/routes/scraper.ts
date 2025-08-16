import { Router } from 'express';
import { scraperOrchestrator } from '../index';
import { logger } from '../utils/logger';

export const scraperRouter = Router();

// Get scraper status
scraperRouter.get('/status', (req, res) => {
  const status = scraperOrchestrator.getStatus();
  res.json(status);
});

// Trigger manual scraping job
scraperRouter.post('/jobs', async (req, res, next) => {
  try {
    const { platform, searchQuery, maxItems = 100 } = req.body;
    
    if (!platform) {
      return res.status(400).json({ error: 'Platform is required' });
    }
    
    // TODO: Implement actual scraping logic based on platform
    logger.info(`Manual scraping job requested for ${platform}`);
    
    res.json({
      message: 'Scraping job queued',
      platform,
      searchQuery,
      maxItems,
    });
  } catch (error) {
    next(error);
  }
});

// Get scraping job history
scraperRouter.get('/jobs', async (req, res, next) => {
  try {
    // TODO: Fetch from scrapingJobsCollection
    res.json({
      jobs: [],
      total: 0,
    });
  } catch (error) {
    next(error);
  }
});