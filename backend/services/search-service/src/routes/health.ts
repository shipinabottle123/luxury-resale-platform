import { Router, Request, Response } from 'express';
import { elasticsearchClient } from '../utils/elasticsearch';

export const healthRouter = Router();

healthRouter.get('/', async (req: Request, res: Response) => {
  try {
    // Check Elasticsearch connection
    const esHealth = await elasticsearchClient.cluster.health();
    
    res.status(200).json({
      status: 'healthy',
      service: 'search-service',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      elasticsearch: {
        status: esHealth.status,
        nodes: esHealth.number_of_nodes,
      }
    });
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      service: 'search-service',
      error: error.message,
      timestamp: new Date().toISOString(),
    });
  }
});