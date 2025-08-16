import { Router, Request, Response } from 'express';
import { PaymentService } from '../services/paymentService';
import { connectDatabase } from '../utils/database';
import { config } from '../config';

const router = Router();

/**
 * GET /health
 * Basic health check
 */
router.get('/', async (req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    service: 'payment-service',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

/**
 * GET /health/detailed
 * Detailed health check including dependencies
 */
router.get('/detailed', async (req: Request, res: Response) => {
  const checks = {
    service: 'healthy',
    database: 'unknown',
    stripe: 'unknown',
    paypal: 'unknown',
    redis: 'unknown',
    rabbitmq: 'unknown',
  };

  // Check database connection
  try {
    const db = await connectDatabase();
    await db.$queryRaw`SELECT 1`;
    checks.database = 'healthy';
  } catch (error) {
    checks.database = 'unhealthy';
  }

  // Check Stripe
  if (config.STRIPE_SECRET_KEY) {
    checks.stripe = 'configured';
  } else {
    checks.stripe = 'not_configured';
  }

  // Check PayPal
  if (config.PAYPAL_CLIENT_ID) {
    checks.paypal = 'configured';
  } else {
    checks.paypal = 'not_configured';
  }

  const overallStatus = 
    checks.database === 'unhealthy' ? 'degraded' :
    Object.values(checks).some(v => v === 'unhealthy') ? 'degraded' :
    'healthy';

  res.status(overallStatus === 'healthy' ? 200 : 503).json({
    status: overallStatus,
    service: 'payment-service',
    checks,
    timestamp: new Date().toISOString(),
    environment: config.NODE_ENV,
    features: {
      stripe: config.STRIPE_MODE,
      paypal: config.PAYPAL_MODE,
      webhooksEnabled: config.enableWebhooks,
    },
  });
});

export { router as healthRouter };