import { BaseWorker } from './baseWorker';
import { Job, queueManager } from '../queue/queueManager';
import { logger } from '../utils/logger';
import WebSocket from 'ws';

interface NotificationJob {
  type: 'push' | 'in-app' | 'sms' | 'price-alert' | 'stock-alert' | 'wishlist';
  userId?: string;
  userIds?: string[];
  title: string;
  message: string;
  data?: any;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  channels?: ('push' | 'email' | 'sms' | 'in-app')[];
  metadata?: any;
}

interface NotificationResult {
  success: boolean;
  delivered: number;
  failed: number;
  errors?: string[];
}

export class NotificationWorker extends BaseWorker {
  private wsConnections: Map<string, WebSocket> = new Map();
  private fcmTokens: Map<string, string[]> = new Map(); // User FCM tokens cache

  constructor() {
    super({
      queueName: 'notification.push',
      concurrency: 10,
      maxRetries: 3,
      timeout: 30000,
    });
  }

  async process(job: Job): Promise<void> {
    const notification = job.data as NotificationJob;

    // Validate notification data
    this.validateNotification(notification);

    // Determine target users
    const targetUsers = await this.getTargetUsers(notification);

    if (targetUsers.length === 0) {
      this.log('warn', 'No target users for notification', { notification });
      return;
    }

    // Send notifications based on type and channels
    const result = await this.sendNotifications(notification, targetUsers);

    // Track notification metrics
    await this.trackNotificationMetrics(notification, result);

    if (!result.success) {
      throw new Error(`Notification delivery failed: ${result.errors?.join(', ')}`);
    }
  }

  private validateNotification(notification: NotificationJob): void {
    if (!notification.type) {
      throw new Error('Notification type is required');
    }

    if (!notification.title || !notification.message) {
      throw new Error('Title and message are required');
    }

    if (!notification.userId && !notification.userIds) {
      throw new Error('Target user(s) required');
    }
  }

  private async getTargetUsers(notification: NotificationJob): Promise<string[]> {
    if (notification.userIds) {
      return notification.userIds;
    }

    if (notification.userId) {
      return [notification.userId];
    }

    // For broadcast notifications, get all users with notification preferences
    if (notification.type === 'price-alert' || notification.type === 'stock-alert') {
      return await this.getUsersWithAlertPreferences(notification.type);
    }

    return [];
  }

  private async sendNotifications(
    notification: NotificationJob,
    targetUsers: string[]
  ): Promise<NotificationResult> {
    const channels = notification.channels || this.getDefaultChannels(notification.type);
    const results = {
      success: false,
      delivered: 0,
      failed: 0,
      errors: [] as string[],
    };

    for (const channel of channels) {
      try {
        switch (channel) {
          case 'push':
            const pushResult = await this.sendPushNotifications(notification, targetUsers);
            results.delivered += pushResult.delivered;
            results.failed += pushResult.failed;
            break;

          case 'in-app':
            const inAppResult = await this.sendInAppNotifications(notification, targetUsers);
            results.delivered += inAppResult.delivered;
            results.failed += inAppResult.failed;
            break;

          case 'sms':
            const smsResult = await this.sendSmsNotifications(notification, targetUsers);
            results.delivered += smsResult.delivered;
            results.failed += smsResult.failed;
            break;

          case 'email':
            await this.queueEmailNotifications(notification, targetUsers);
            results.delivered += targetUsers.length;
            break;
        }
      } catch (error) {
        results.errors.push(`${channel}: ${error.message}`);
        this.log('error', `Failed to send ${channel} notifications`, error);
      }
    }

    results.success = results.delivered > 0;
    return results;
  }

  private async sendPushNotifications(
    notification: NotificationJob,
    targetUsers: string[]
  ): Promise<{ delivered: number; failed: number }> {
    let delivered = 0;
    let failed = 0;

    for (const userId of targetUsers) {
      try {
        const tokens = await this.getUserFcmTokens(userId);
        
        if (tokens.length === 0) {
          failed++;
          continue;
        }

        // In production, use Firebase Admin SDK
        if (process.env.NODE_ENV === 'development') {
          // Simulate push notification
          this.log('debug', 'Push notification (dev)', {
            userId,
            title: notification.title,
            message: notification.message,
          });
          delivered++;
        } else {
          // Production implementation with FCM
          // await admin.messaging().sendMulticast({
          //   tokens,
          //   notification: {
          //     title: notification.title,
          //     body: notification.message,
          //   },
          //   data: notification.data,
          //   priority: this.mapPriority(notification.priority),
          // });
          throw new Error('Production push notifications not implemented');
        }
      } catch (error) {
        failed++;
        this.log('error', `Failed to send push to user ${userId}`, error);
      }
    }

    return { delivered, failed };
  }

  private async sendInAppNotifications(
    notification: NotificationJob,
    targetUsers: string[]
  ): Promise<{ delivered: number; failed: number }> {
    let delivered = 0;
    let failed = 0;

    // Store notification in database for in-app display
    await this.storeInAppNotification(notification, targetUsers);

    // Send real-time notification via WebSocket if user is online
    for (const userId of targetUsers) {
      const ws = this.wsConnections.get(userId);
      
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({
            type: 'notification',
            data: {
              id: `notif_${Date.now()}`,
              type: notification.type,
              title: notification.title,
              message: notification.message,
              data: notification.data,
              timestamp: new Date(),
              read: false,
            },
          }));
          delivered++;
        } catch (error) {
          failed++;
          this.log('error', `Failed to send WebSocket notification to ${userId}`, error);
        }
      } else {
        // User offline, notification stored for later retrieval
        delivered++;
      }
    }

    return { delivered, failed };
  }

  private async sendSmsNotifications(
    notification: NotificationJob,
    targetUsers: string[]
  ): Promise<{ delivered: number; failed: number }> {
    let delivered = 0;
    let failed = 0;

    for (const userId of targetUsers) {
      try {
        const phoneNumber = await this.getUserPhoneNumber(userId);
        
        if (!phoneNumber) {
          failed++;
          continue;
        }

        // In production, use Twilio or similar
        if (process.env.NODE_ENV === 'development') {
          // Simulate SMS
          this.log('debug', 'SMS notification (dev)', {
            userId,
            phoneNumber,
            message: `${notification.title}: ${notification.message}`,
          });
          delivered++;
        } else {
          // Production Twilio implementation
          throw new Error('Production SMS not implemented');
        }
      } catch (error) {
        failed++;
        this.log('error', `Failed to send SMS to user ${userId}`, error);
      }
    }

    return { delivered, failed };
  }

  private async queueEmailNotifications(
    notification: NotificationJob,
    targetUsers: string[]
  ): Promise<void> {
    // Get user emails and queue email jobs
    const userEmails = await this.getUserEmails(targetUsers);

    for (const { userId, email } of userEmails) {
      await queueManager.publish('email.send', {
        to: email,
        subject: notification.title,
        template: this.getEmailTemplate(notification.type),
        data: {
          userId,
          message: notification.message,
          ...notification.data,
        },
      });
    }
  }

  private getDefaultChannels(type: string): ('push' | 'email' | 'sms' | 'in-app')[] {
    const channelMap = {
      'price-alert': ['push', 'email', 'in-app'],
      'stock-alert': ['push', 'in-app'],
      'wishlist': ['push', 'email'],
      'push': ['push'],
      'in-app': ['in-app'],
      'sms': ['sms'],
    };

    return channelMap[type] || ['in-app'];
  }

  private mapPriority(priority?: string): 'high' | 'normal' {
    return priority === 'urgent' || priority === 'high' ? 'high' : 'normal';
  }

  private getEmailTemplate(type: string): string {
    const templates = {
      'price-alert': 'price-alert',
      'stock-alert': 'stock-alert',
      'wishlist': 'wishlist-update',
    };

    return templates[type] || 'notification';
  }

  private async getUserFcmTokens(userId: string): Promise<string[]> {
    // Check cache first
    if (this.fcmTokens.has(userId)) {
      return this.fcmTokens.get(userId)!;
    }

    // In production, fetch from database
    // const tokens = await db.fcmTokens.findAll({ where: { userId } });
    
    // Simulate for development
    const tokens = process.env.NODE_ENV === 'development' 
      ? [`fcm_token_${userId}`] 
      : [];

    this.fcmTokens.set(userId, tokens);
    return tokens;
  }

  private async getUserPhoneNumber(userId: string): Promise<string | null> {
    // In production, fetch from database
    // const user = await db.users.findOne({ where: { id: userId } });
    // return user?.phoneNumber;
    
    return process.env.NODE_ENV === 'development' 
      ? `+1555000${userId.substring(0, 4)}` 
      : null;
  }

  private async getUserEmails(userIds: string[]): Promise<{ userId: string; email: string }[]> {
    // In production, batch fetch from database
    // const users = await db.users.findAll({ where: { id: userIds } });
    
    // Simulate for development
    return userIds.map(userId => ({
      userId,
      email: `user${userId}@example.com`,
    }));
  }

  private async getUsersWithAlertPreferences(alertType: string): Promise<string[]> {
    // In production, query users with specific alert preferences
    // const users = await db.userPreferences.findAll({
    //   where: { [`${alertType}_enabled`]: true }
    // });
    
    return [];
  }

  private async storeInAppNotification(
    notification: NotificationJob,
    targetUsers: string[]
  ): Promise<void> {
    // Store notification in database for each user
    // await db.notifications.bulkCreate(
    //   targetUsers.map(userId => ({
    //     userId,
    //     type: notification.type,
    //     title: notification.title,
    //     message: notification.message,
    //     data: notification.data,
    //     read: false,
    //     createdAt: new Date(),
    //   }))
    // );
    
    this.log('debug', 'Stored in-app notifications', {
      count: targetUsers.length,
      type: notification.type,
    });
  }

  private async trackNotificationMetrics(
    notification: NotificationJob,
    result: NotificationResult
  ): Promise<void> {
    const metrics = {
      type: notification.type,
      priority: notification.priority,
      delivered: result.delivered,
      failed: result.failed,
      successRate: result.delivered / (result.delivered + result.failed),
      timestamp: new Date(),
    };

    this.log('info', 'Notification metrics', metrics);
  }

  /**
   * Register WebSocket connection for real-time notifications
   */
  registerWebSocket(userId: string, ws: WebSocket): void {
    this.wsConnections.set(userId, ws);
    
    ws.on('close', () => {
      this.wsConnections.delete(userId);
    });
  }

  /**
   * Unregister WebSocket connection
   */
  unregisterWebSocket(userId: string): void {
    const ws = this.wsConnections.get(userId);
    if (ws) {
      ws.close();
      this.wsConnections.delete(userId);
    }
  }
}

export class PriceAlertWorker extends BaseWorker {
  constructor() {
    super({
      queueName: 'notification.price-alert',
      concurrency: 5,
      maxRetries: 3,
      timeout: 60000,
    });
  }

  async process(job: Job): Promise<void> {
    const { type } = job.data;

    if (type === 'check-price-drops') {
      await this.checkPriceDrops();
    } else {
      throw new Error(`Unknown price alert type: ${type}`);
    }
  }

  private async checkPriceDrops(): Promise<void> {
    // Get all active price alerts
    const alerts = await this.getActivePriceAlerts();
    
    this.log('info', `Checking ${alerts.length} price alerts`);

    for (const alert of alerts) {
      try {
        // Check current price
        const currentPrice = await this.getCurrentPrice(alert.productId);
        
        if (currentPrice < alert.targetPrice) {
          // Price dropped below target, send notification
          await queueManager.publish('notification.push', {
            type: 'price-alert',
            userId: alert.userId,
            title: 'Price Drop Alert!',
            message: `${alert.productName} is now available for $${currentPrice} (was $${alert.originalPrice})`,
            data: {
              productId: alert.productId,
              productName: alert.productName,
              currentPrice,
              originalPrice: alert.originalPrice,
              targetPrice: alert.targetPrice,
              url: alert.productUrl,
            },
            priority: 'high',
            channels: ['push', 'email', 'in-app'],
          });

          // Mark alert as triggered
          await this.markAlertTriggered(alert.id);
        }
      } catch (error) {
        this.log('error', `Failed to check price for alert ${alert.id}`, error);
      }
    }
  }

  private async getActivePriceAlerts(): Promise<any[]> {
    // In production, fetch from database
    // return await db.priceAlerts.findAll({ where: { active: true } });
    
    return [];
  }

  private async getCurrentPrice(productId: string): Promise<number> {
    // In production, fetch from search index or scrape fresh data
    // const product = await elasticsearch.get({ index: 'products', id: productId });
    // return product.body._source.price;
    
    return Math.random() * 1000;
  }

  private async markAlertTriggered(alertId: string): Promise<void> {
    // In production, update database
    // await db.priceAlerts.update(
    //   { triggered: true, triggeredAt: new Date() },
    //   { where: { id: alertId } }
    // );
    
    this.log('debug', `Price alert triggered: ${alertId}`);
  }
}