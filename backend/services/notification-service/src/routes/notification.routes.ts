import { Router, Request, Response } from 'express';
import { NotificationService } from '../services/notification.service';
import { TemplateService } from '../templates/template.service';
import { NotificationQueue } from '../queue/notification.queue';
import { authenticate, authorize } from '../middleware/auth.middleware';
import { validateRequest } from '../middleware/validation.middleware';
import { 
  sendNotificationSchema, 
  bulkNotificationSchema,
  updatePreferencesSchema 
} from '../middleware/validation.middleware';
import { logger } from '../utils/logger';
import { PrismaClient } from '@prisma/client';

const router = Router();
const notificationService = new NotificationService();
const templateService = new TemplateService();
const notificationQueue = new NotificationQueue();
const prisma = new PrismaClient();

interface AuthRequest extends Request {
  user?: {
    userId: string;
    email: string;
    role: string;
  };
}

// Send a notification
router.post(
  '/notifications',
  authenticate,
  validateRequest(sendNotificationSchema),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await notificationService.sendNotification({
        ...req.body,
        userId: req.body.userId || req.user!.userId,
      });

      if (result.success) {
        res.status(201).json(result);
      } else {
        res.status(400).json(result);
      }
    } catch (error) {
      logger.error('Send notification error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Send bulk notifications (admin only)
router.post(
  '/notifications/bulk',
  authenticate,
  authorize('ADMIN'),
  validateRequest(bulkNotificationSchema),
  async (req: Request, res: Response) => {
    try {
      const results = await notificationService.sendBulkNotifications(req.body);
      
      const successCount = results.filter(r => r.success).length;
      const failureCount = results.filter(r => !r.success).length;

      res.json({
        total: results.length,
        success: successCount,
        failed: failureCount,
        results,
      });
    } catch (error) {
      logger.error('Bulk notification error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Get user's notifications
router.get(
  '/users/:userId/notifications',
  authenticate,
  async (req: AuthRequest, res: Response) => {
    try {
      // Verify user is accessing their own notifications or is admin
      if (req.params.userId !== req.user!.userId && req.user!.role !== 'ADMIN') {
        res.status(403).json({ error: 'Access denied' });
        return;
      }

      const limit = parseInt(req.query.limit as string) || 20;
      const offset = parseInt(req.query.offset as string) || 0;
      const status = req.query.status as string;

      const notifications = await prisma.notification.findMany({
        where: {
          userId: req.params.userId,
          ...(status && { status }),
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      });

      res.json(notifications);
    } catch (error) {
      logger.error('Get notifications error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Mark notification as read
router.patch(
  '/notifications/:notificationId/read',
  authenticate,
  async (req: AuthRequest, res: Response) => {
    try {
      const notification = await prisma.notification.findUnique({
        where: { id: req.params.notificationId },
      });

      if (!notification) {
        res.status(404).json({ error: 'Notification not found' });
        return;
      }

      // Verify user owns this notification
      if (notification.userId !== req.user!.userId && req.user!.role !== 'ADMIN') {
        res.status(403).json({ error: 'Access denied' });
        return;
      }

      await notificationService.markAsRead(req.params.notificationId);
      res.json({ success: true });
    } catch (error) {
      logger.error('Mark as read error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Get user preferences
router.get(
  '/users/:userId/preferences',
  authenticate,
  async (req: AuthRequest, res: Response) => {
    try {
      if (req.params.userId !== req.user!.userId && req.user!.role !== 'ADMIN') {
        res.status(403).json({ error: 'Access denied' });
        return;
      }

      const preferences = await prisma.userPreference.findUnique({
        where: { userId: req.params.userId },
      });

      if (!preferences) {
        // Return default preferences
        res.json({
          userId: req.params.userId,
          emailEnabled: true,
          smsEnabled: true,
          pushEnabled: true,
          marketingEmails: true,
          priceAlerts: true,
          orderUpdates: true,
          newListings: true,
          recommendations: true,
          timezone: 'UTC',
        });
      } else {
        res.json(preferences);
      }
    } catch (error) {
      logger.error('Get preferences error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Update user preferences
router.put(
  '/users/:userId/preferences',
  authenticate,
  validateRequest(updatePreferencesSchema),
  async (req: AuthRequest, res: Response) => {
    try {
      if (req.params.userId !== req.user!.userId && req.user!.role !== 'ADMIN') {
        res.status(403).json({ error: 'Access denied' });
        return;
      }

      const preferences = await prisma.userPreference.upsert({
        where: { userId: req.params.userId },
        update: req.body,
        create: {
          userId: req.params.userId,
          ...req.body,
        },
      });

      res.json(preferences);
    } catch (error) {
      logger.error('Update preferences error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Unsubscribe endpoint
router.post(
  '/unsubscribe',
  async (req: Request, res: Response) => {
    try {
      const { token, type } = req.body;

      if (!token) {
        res.status(400).json({ error: 'Token required' });
        return;
      }

      // Validate token and get userId
      const emailService = new (await import('../services/email.service')).EmailService();
      const userId = await emailService.validateUnsubscribeToken(token);

      if (!userId) {
        res.status(400).json({ error: 'Invalid or expired token' });
        return;
      }

      // Update preferences
      if (type) {
        // Unsubscribe from specific type
        await prisma.userPreference.update({
          where: { userId },
          data: {
            [`${type}Enabled`]: false,
          },
        });
      } else {
        // Unsubscribe from all
        await prisma.userPreference.update({
          where: { userId },
          data: {
            emailEnabled: false,
            marketingEmails: false,
          },
        });
      }

      res.json({ success: true, message: 'Successfully unsubscribed' });
    } catch (error) {
      logger.error('Unsubscribe error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Get queue metrics (admin only)
router.get(
  '/admin/queue/metrics',
  authenticate,
  authorize('ADMIN'),
  async (req: Request, res: Response) => {
    try {
      const metrics = await notificationQueue.getQueueMetrics();
      res.json(metrics);
    } catch (error) {
      logger.error('Get queue metrics error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Retry failed notification (admin only)
router.post(
  '/admin/notifications/:notificationId/retry',
  authenticate,
  authorize('ADMIN'),
  async (req: Request, res: Response) => {
    try {
      await notificationService.retryNotification(req.params.notificationId);
      res.json({ success: true });
    } catch (error) {
      logger.error('Retry notification error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

export default router;