import { Router } from 'express';
import { createClient } from 'redis';
import { config } from '../config';

export const healthRouter = Router();

healthRouter.get('/', async (_req, res) => {
  const health = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: config.NODE_ENV,
  };
  
  res.json(health);
});

healthRouter.get('/ready', async (_req, res) => {
  try {
    // Check Redis connection
    const redis = createClient({ url: config.REDIS_URL });
    await redis.connect();
    await redis.ping();
    await redis.disconnect();
    
    res.json({
      status: 'ready',
      services: {
        redis: 'connected',
      },
    });
  } catch (error) {
    res.status(503).json({
      status: 'not ready',
      error: 'Service dependencies not available',
    });
  }
});