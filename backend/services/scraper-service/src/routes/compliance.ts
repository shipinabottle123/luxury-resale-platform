import { Router } from 'express';
import robotsParser from 'robots-parser';
import axios from 'axios';
import { complianceCollection } from '../index';
import { logger } from '../utils/logger';

export const complianceRouter = Router();

// Check platform compliance
complianceRouter.get('/check/:platform', async (req, res, next) => {
  try {
    const { platform } = req.params;
    
    // TODO: Map platform to actual domain
    const platformDomains: Record<string, string> = {
      VESTIAIRE_COLLECTIVE: 'https://us.vestiairecollective.com',
      THE_REALREAL: 'https://www.therealreal.com',
      FASHIONPHILE: 'https://www.fashionphile.com',
      REBAG: 'https://www.rebag.com',
      STOCKX: 'https://stockx.com',
      POSHMARK: 'https://poshmark.com',
      EBAY: 'https://www.ebay.com',
      THREDUP: 'https://www.thredup.com',
      WHAT_GOES_AROUND: 'https://www.whatgoesaroundnyc.com',
    };
    
    const domain = platformDomains[platform];
    if (!domain) {
      return res.status(400).json({ error: 'Invalid platform' });
    }
    
    // Check robots.txt
    const robotsUrl = `${domain}/robots.txt`;
    const robotsResponse = await axios.get(robotsUrl);
    const robots = robotsParser(robotsUrl, robotsResponse.data);
    
    const canScrape = robots.isAllowed('*', '/') ?? true;
    const crawlDelay = robots.getCrawlDelay('*') ?? 0;
    
    // Save compliance info
    await complianceCollection.updateOne(
      { platform },
      {
        $set: {
          platform,
          domain,
          canScrape,
          crawlDelay,
          robotsTxt: robotsResponse.data,
          checkedAt: new Date(),
        },
      },
      { upsert: true }
    );
    
    res.json({
      platform,
      domain,
      canScrape,
      crawlDelay,
      message: canScrape ? 'Scraping allowed' : 'Scraping not allowed by robots.txt',
    });
  } catch (error) {
    next(error);
  }
});

// Get all platform compliance status
complianceRouter.get('/status', async (req, res, next) => {
  try {
    const compliance = await complianceCollection.find({}).toArray();
    res.json({ platforms: compliance });
  } catch (error) {
    next(error);
  }
});