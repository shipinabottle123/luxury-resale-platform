import { NotificationWorker } from '../../../workers/src/workers/notificationWorker';
import { queueManager } from '../../../workers/src/queue/queueManager';
import { logger } from '../utils/logger';
import { renderTemplate } from '../templates/templateRenderer';
import sgMail from '@sendgrid/mail';
import twilio from 'twilio';
import { v4 as uuidv4 } from 'uuid';

export interface NotificationRequest {
  type: 'email' | 'sms' | 'push' | 'in_app';
  recipient: string;
  subject?: string;
  template: string;
  data: Record<string, any>;
  priority?: 'low' | 'normal' | 'high';
  scheduledFor?: Date;
  metadata?: Record<string, any>;
}

export interface NotificationPreferences {
  userId: string;
  email: {
    enabled: boolean;
    categories: {
      marketing: boolean;
      transactional: boolean;
      alerts: boolean;
      updates: boolean;
    };
  };
  sms: {
    enabled: boolean;
    categories: {
      alerts: boolean;
      authentication: boolean;
    };
  };
  push: {
    enabled: boolean;
    token?: string;
  };
}

export interface NotificationLog {
  id: string;
  userId: string;
  type: string;
  status: 'pending' | 'sent' | 'failed' | 'bounced';
  sentAt?: Date;
  error?: string;
  metadata?: Record<string, any>;
}

/**
 * NotificationService - Handles all notification operations
 * Leverages existing NotificationWorker for async processing
 */
export class NotificationService {
  private static instance: NotificationService;
  private notificationWorker: NotificationWorker;
  private twilioClient?: twilio.Twilio;
  private preferences: Map<string, NotificationPreferences> = new Map();
  private logs: Map<string, NotificationLog> = new Map();

  private constructor() {
    this.notificationWorker = new NotificationWorker();
    
    // Initialize SendGrid
    if (process.env.SENDGRID_API_KEY) {
      sgMail.setApiKey(process.env.SENDGRID_API_KEY);
    }
    
    // Initialize Twilio
    if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
      this.twilioClient = twilio(
        process.env.TWILIO_ACCOUNT_SID,
        process.env.TWILIO_AUTH_TOKEN
      );
    }
  }

  static getInstance(): NotificationService {
    if (!NotificationService.instance) {
      NotificationService.instance = new NotificationService();
    }
    return NotificationService.instance;
  }

  async initialize(): Promise<void> {
    await this.notificationWorker.start();
    logger.info('Notification service initialized with worker integration');
  }

  async shutdown(): Promise<void> {
    await this.notificationWorker.stop();
    logger.info('Notification service shut down');
  }

  /**
   * Send a notification
   */
  async send(request: NotificationRequest, async: boolean = true): Promise<NotificationLog> {
    const log: NotificationLog = {
      id: `notif_${uuidv4()}`,
      userId: request.recipient,
      type: request.type,
      status: 'pending',
      metadata: request.metadata,
    };

    this.logs.set(log.id, log);

    // Check user preferences
    const prefs = await this.getUserPreferences(request.recipient);
    if (!this.shouldSendNotification(request, prefs)) {
      log.status = 'failed';
      log.error = 'User has disabled this notification type';
      return log;
    }

    if (async) {
      // Queue for async processing
      await queueManager.addJob('notification.send', {
        ...request,
        notificationId: log.id,
        timestamp: new Date().toISOString(),
      });
      
      return log;
    }

    // Process synchronously
    try {
      switch (request.type) {
        case 'email':
          await this.sendEmail(request);
          break;
        case 'sms':
          await this.sendSMS(request);
          break;
        case 'push':
          await this.sendPushNotification(request);
          break;
        case 'in_app':
          await this.sendInAppNotification(request);
          break;
      }

      log.status = 'sent';
      log.sentAt = new Date();
    } catch (error: any) {
      logger.error('Failed to send notification:', error);
      log.status = 'failed';
      log.error = error.message;
    }

    return log;
  }

  /**
   * Send email notification
   */
  private async sendEmail(request: NotificationRequest): Promise<void> {
    const html = await renderTemplate(request.template, request.data);
    
    const msg = {
      to: request.recipient,
      from: process.env.EMAIL_FROM || 'noreply@luxuryresale.com',
      subject: request.subject || 'Notification',
      html,
      trackingSettings: {
        clickTracking: { enable: true },
        openTracking: { enable: true },
      },
    };

    await sgMail.send(msg);
    logger.info(`Email sent to ${request.recipient}`);
  }

  /**
   * Send SMS notification
   */
  private async sendSMS(request: NotificationRequest): Promise<void> {
    if (!this.twilioClient) {
      throw new Error('SMS provider not configured');
    }

    const message = await renderTemplate(request.template, request.data, 'sms');
    
    await this.twilioClient.messages.create({
      body: message,
      to: request.recipient,
      from: process.env.TWILIO_PHONE_NUMBER,
    });

    logger.info(`SMS sent to ${request.recipient}`);
  }

  /**
   * Send push notification
   */
  private async sendPushNotification(request: NotificationRequest): Promise<void> {
    // Implementation would depend on push service (FCM, APNS, etc.)
    logger.info(`Push notification queued for ${request.recipient}`);
  }

  /**
   * Send in-app notification
   */
  private async sendInAppNotification(request: NotificationRequest): Promise<void> {
    // Store in database for retrieval by app
    logger.info(`In-app notification created for ${request.recipient}`);
  }

  /**
   * Get user notification preferences
   */
  async getUserPreferences(userId: string): Promise<NotificationPreferences> {
    // Check cache
    if (this.preferences.has(userId)) {
      return this.preferences.get(userId)!;
    }

    // Default preferences
    const defaultPrefs: NotificationPreferences = {
      userId,
      email: {
        enabled: true,
        categories: {
          marketing: true,
          transactional: true,
          alerts: true,
          updates: true,
        },
      },
      sms: {
        enabled: false,
        categories: {
          alerts: true,
          authentication: true,
        },
      },
      push: {
        enabled: false,
      },
    };

    // TODO: Load from database
    this.preferences.set(userId, defaultPrefs);
    return defaultPrefs;
  }

  /**
   * Update user notification preferences
   */
  async updateUserPreferences(
    userId: string,
    preferences: Partial<NotificationPreferences>
  ): Promise<NotificationPreferences> {
    const current = await this.getUserPreferences(userId);
    const updated = { ...current, ...preferences, userId };
    
    this.preferences.set(userId, updated);
    
    // TODO: Save to database
    
    return updated;
  }

  /**
   * Check if notification should be sent based on preferences
   */
  private shouldSendNotification(
    request: NotificationRequest,
    preferences: NotificationPreferences
  ): boolean {
    switch (request.type) {
      case 'email':
        return preferences.email.enabled;
      case 'sms':
        return preferences.sms.enabled;
      case 'push':
        return preferences.push.enabled;
      case 'in_app':
        return true; // Always allow in-app
      default:
        return false;
    }
  }

  /**
   * Get notification logs for a user
   */
  async getUserNotificationLogs(userId: string, limit: number = 50): Promise<NotificationLog[]> {
    const logs = Array.from(this.logs.values())
      .filter(log => log.userId === userId)
      .sort((a, b) => {
        const dateA = a.sentAt || new Date(0);
        const dateB = b.sentAt || new Date(0);
        return dateB.getTime() - dateA.getTime();
      })
      .slice(0, limit);
    
    return logs;
  }

  /**
   * Mark notification as read
   */
  async markAsRead(notificationId: string): Promise<void> {
    const log = this.logs.get(notificationId);
    if (log) {
      log.metadata = { ...log.metadata, readAt: new Date() };
    }
  }

  /**
   * Send bulk notifications
   */
  async sendBulk(
    recipients: string[],
    template: string,
    data: Record<string, any>
  ): Promise<{ sent: number; failed: number }> {
    let sent = 0;
    let failed = 0;

    // Queue all notifications
    for (const recipient of recipients) {
      try {
        await queueManager.addJob('notification.send', {
          type: 'email',
          recipient,
          template,
          data,
          priority: 'low',
        });
        sent++;
      } catch (error) {
        logger.error(`Failed to queue notification for ${recipient}:`, error);
        failed++;
      }
    }

    return { sent, failed };
  }
}