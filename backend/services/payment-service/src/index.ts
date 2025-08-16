import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import 'express-async-errors';
import { config } from './config';
import { logger } from './utils/logger';
import paymentRoutes from './routes/payment.routes';
import webhookRoutes from './routes/webhook.routes';

const app = express();

// Security middleware
app.use(helmet());
app.use(cors({
  origin: config.isDevelopment ? '*' : process.env.ALLOWED_ORIGINS?.split(','),
  credentials: true,
}));
app.use(compression());

// Parse JSON bodies (except for webhooks which need raw body)
app.use((req, res, next) => {
  if (req.path.startsWith('/webhooks/')) {
    next();
  } else {
    express.json()(req, res, next);
  }
});

// Raw body for webhook signature verification
app.use('/webhooks', express.raw({ type: 'application/json' }));

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy',
    service: 'payment-service',
    timestamp: new Date().toISOString(),
  });
});

// Routes
app.use('/', paymentRoutes);
app.use('/', webhookRoutes);

// Error handling middleware
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error('Unhandled error', err);
  
  res.status(500).json({
    error: config.isDevelopment ? err.message : 'Internal server error',
    ...(config.isDevelopment && { stack: err.stack }),
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Start server
const PORT = config.port;
app.listen(PORT, () => {
  logger.info(`Payment service running on port ${PORT}`);
  logger.info(`Environment: ${config.env}`);
});