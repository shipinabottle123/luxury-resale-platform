import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import 'express-async-errors';
import { config } from './config';
import { logger } from './utils/logger';
import notificationRoutes from './routes/notification.routes';

const app = express();

// Security middleware
app.use(helmet());
app.use(cors({
  origin: config.isDevelopment ? '*' : process.env.ALLOWED_ORIGINS?.split(','),
  credentials: true,
}));
app.use(compression());

// Parse JSON bodies
app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy',
    service: 'notification-service',
    timestamp: new Date().toISOString(),
    providers: {
      email: config.email.provider,
      sms: config.sms.provider,
    },
  });
});

// Routes
app.use('/', notificationRoutes);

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
  logger.info(`Notification service running on port ${PORT}`);
  logger.info(`Environment: ${config.env}`);
  logger.info(`Email provider: ${config.email.provider}`);
  logger.info(`SMS provider: ${config.sms.provider}`);
});