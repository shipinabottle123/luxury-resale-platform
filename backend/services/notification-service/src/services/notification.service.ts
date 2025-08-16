import { 
  PrismaClient, 
  NotificationStatus, 
  NotificationChannel, 
  Priority 
} from '@prisma/client';
import { 
  SendNotificationDto, 
  BulkNotificationDto, 
  NotificationResponse,
  NotificationRecipient 
} from '../interfaces/notification.interface';
import { EmailService } from './email.service';
import { SMSService } from './sms.service';
import { TemplateService } from '../templates/template.service';
import { logger } from '../utils/logger';
import { v4 as uuidv4 } from 'uuid';

export class NotificationService {
  private prisma: PrismaClient;
  private emailService: EmailService;
  private smsService: SMSService;
  private templateService: TemplateService;

  constructor() {
    this.prisma = new PrismaClient();
    this.emailService = new EmailService();
    this.smsService = new SMSService();
    this.templateService = new TemplateService();
  }

  async sendNotification(dto: SendNotificationDto): Promise<NotificationResponse> {
    try {
      // Get user preferences and contact info
      const recipient = await this.getRecipient(dto.userId);
      
      if (!recipient) {
        throw new Error('Recipient not found');
      }

      // Determine channels to use
      const channels = this.determineChannels(dto, recipient);
      
      if (channels.length === 0) {
        logger.warn('No valid channels for notification', { userId: dto.userId });
        return {
          success: false,
          error: 'No valid notification channels available',
        };
      }

      // Create notification records for each channel
      const notifications = await Promise.all(
        channels.map(channel => this.createNotificationRecord({
          ...dto,
          channel,
          recipientEmail: channel === NotificationChannel.EMAIL ? recipient.email : undefined,
          recipientPhone: channel === NotificationChannel.SMS ? recipient.phone : undefined,
          recipientToken: channel === NotificationChannel.PUSH ? recipient.pushToken : undefined,
        }))
      );

      // Process immediately if not scheduled
      if (!dto.scheduledFor || dto.scheduledFor <= new Date()) {
        await Promise.all(
          notifications.map(notification => this.processNotification(notification.id))
        );
      }

      return {
        success: true,
        notificationId: notifications[0].id,
        status: notifications[0].status,
        scheduledFor: dto.scheduledFor,
      };
    } catch (error) {
      logger.error('Failed to send notification', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to send notification',
      };
    }
  }

  async sendBulkNotifications(dto: BulkNotificationDto): Promise<NotificationResponse[]> {
    try {
      const results = await Promise.all(
        dto.userIds.map(userId => 
          this.sendNotification({
            ...dto,
            userId,
          })
        )
      );

      return results;
    } catch (error) {
      logger.error('Failed to send bulk notifications', error);
      return dto.userIds.map(() => ({
        success: false,
        error: 'Failed to send notification',
      }));
    }
  }

  async processNotification(notificationId: string): Promise<void> {
    try {
      const notification = await this.prisma.notification.findUnique({
        where: { id: notificationId },
        include: { template: true },
      });

      if (!notification) {
        throw new Error('Notification not found');
      }

      if (notification.status !== NotificationStatus.PENDING) {
        logger.warn('Notification already processed', { 
          notificationId, 
          status: notification.status 
        });
        return;
      }

      // Update status to sending
      await this.prisma.notification.update({
        where: { id: notificationId },
        data: { status: NotificationStatus.SENDING },
      });

      // Render template if needed
      let content = {
        subject: notification.subject,
        html: undefined as string | undefined,
        text: notification.content,
      };

      if (notification.templateId) {
        content = await this.templateService.renderTemplate(
          notification.templateId,
          notification.channel,
          notification.templateData as Record<string, any>
        );
      }

      // Send based on channel
      let result;
      switch (notification.channel) {
        case NotificationChannel.EMAIL:
          if (!notification.recipientEmail) {
            throw new Error('Email address not provided');
          }
          result = await this.emailService.send({
            to: notification.recipientEmail,
            subject: content.subject || 'Notification',
            html: content.html,
            text: content.text,
            metadata: { notificationId },
          });
          break;

        case NotificationChannel.SMS:
          if (!notification.recipientPhone) {
            throw new Error('Phone number not provided');
          }
          result = await this.smsService.send({
            to: notification.recipientPhone,
            body: content.text,
            metadata: { notificationId },
          });
          break;

        case NotificationChannel.PUSH:
          // Push notification implementation would go here
          logger.warn('Push notifications not yet implemented');
          result = { success: false, error: 'Not implemented' };
          break;

        case NotificationChannel.IN_APP:
          // In-app notifications just need to be marked as sent
          result = { success: true };
          break;

        default:
          throw new Error(`Unsupported channel: ${notification.channel}`);
      }

      // Update notification status
      if (result.success) {
        await this.prisma.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.SENT,
            sentAt: new Date(),
            providerId: result.messageId,
          },
        });

        // Log event
        await this.prisma.notificationEvent.create({
          data: {
            notificationId,
            event: 'sent',
            metadata: { messageId: result.messageId },
          },
        });

        logger.info('Notification sent successfully', { notificationId });
      } else {
        await this.prisma.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.FAILED,
            failedAt: new Date(),
            errorMessage: result.error,
            retryCount: { increment: 1 },
          },
        });

        // Log event
        await this.prisma.notificationEvent.create({
          data: {
            notificationId,
            event: 'failed',
            metadata: { error: result.error },
          },
        });

        logger.error('Notification failed', { notificationId, error: result.error });

        // Retry if within retry limit
        if (notification.retryCount < notification.maxRetries) {
          await this.scheduleRetry(notificationId);
        }
      }
    } catch (error) {
      logger.error('Failed to process notification', error);
      
      await this.prisma.notification.update({
        where: { id: notificationId },
        data: {
          status: NotificationStatus.FAILED,
          failedAt: new Date(),
          errorMessage: error instanceof Error ? error.message : 'Unknown error',
        },
      });
    }
  }

  async retryNotification(notificationId: string): Promise<void> {
    const notification = await this.prisma.notification.update({
      where: { id: notificationId },
      data: {
        status: NotificationStatus.PENDING,
        retryCount: { increment: 1 },
      },
    });

    await this.processNotification(notificationId);
  }

  async processBulkNotifications(notificationIds: string[]): Promise<void> {
    await Promise.all(
      notificationIds.map(id => this.processNotification(id))
    );
  }

  private async getRecipient(userId: string): Promise<NotificationRecipient | null> {
    // In production, this would fetch from user service
    // For now, return mock data
    const preferences = await this.prisma.userPreference.findUnique({
      where: { userId },
    });

    return {
      userId,
      email: `user${userId}@example.com`,
      phone: '+1234567890',
      pushToken: undefined,
      preferences: preferences ? {
        emailEnabled: preferences.emailEnabled,
        smsEnabled: preferences.smsEnabled,
        pushEnabled: preferences.pushEnabled,
        quietHoursStart: preferences.quietHoursStart || undefined,
        quietHoursEnd: preferences.quietHoursEnd || undefined,
        timezone: preferences.timezone,
        unsubscribedTypes: [],
      } : {
        emailEnabled: true,
        smsEnabled: true,
        pushEnabled: true,
        timezone: 'UTC',
      },
    };
  }

  private determineChannels(
    dto: SendNotificationDto, 
    recipient: NotificationRecipient
  ): NotificationChannel[] {
    const channels: NotificationChannel[] = [];
    const requestedChannels = Array.isArray(dto.channel) 
      ? dto.channel 
      : dto.channel 
        ? [dto.channel]
        : [NotificationChannel.EMAIL]; // Default to email

    // Check if within quiet hours
    if (recipient.preferences && this.isInQuietHours(recipient.preferences)) {
      logger.info('Notification delayed due to quiet hours', { userId: dto.userId });
      // Could implement scheduling for after quiet hours
    }

    // Filter channels based on preferences
    for (const channel of requestedChannels) {
      switch (channel) {
        case NotificationChannel.EMAIL:
          if (recipient.email && recipient.preferences?.emailEnabled !== false) {
            channels.push(channel);
          }
          break;
        case NotificationChannel.SMS:
          if (recipient.phone && recipient.preferences?.smsEnabled !== false) {
            channels.push(channel);
          }
          break;
        case NotificationChannel.PUSH:
          if (recipient.pushToken && recipient.preferences?.pushEnabled !== false) {
            channels.push(channel);
          }
          break;
        case NotificationChannel.IN_APP:
          channels.push(channel);
          break;
      }
    }

    return channels;
  }

  private isInQuietHours(preferences: any): boolean {
    if (!preferences.quietHoursStart || !preferences.quietHoursEnd) {
      return false;
    }

    // Simple implementation - would need timezone handling in production
    const now = new Date();
    const currentHour = now.getHours();
    const currentMinute = now.getMinutes();
    const currentTime = currentHour * 60 + currentMinute;

    const [startHour, startMinute] = preferences.quietHoursStart.split(':').map(Number);
    const [endHour, endMinute] = preferences.quietHoursEnd.split(':').map(Number);
    
    const startTime = startHour * 60 + startMinute;
    const endTime = endHour * 60 + endMinute;

    if (startTime <= endTime) {
      return currentTime >= startTime && currentTime < endTime;
    } else {
      // Quiet hours span midnight
      return currentTime >= startTime || currentTime < endTime;
    }
  }

  private async createNotificationRecord(data: any) {
    return await this.prisma.notification.create({
      data: {
        userId: data.userId,
        type: data.type,
        channel: data.channel,
        subject: data.subject,
        content: data.content || '',
        templateId: data.templateId,
        templateData: data.templateData || {},
        recipientEmail: data.recipientEmail,
        recipientPhone: data.recipientPhone,
        recipientToken: data.recipientToken,
        priority: data.priority || Priority.MEDIUM,
        scheduledFor: data.scheduledFor,
        metadata: data.metadata || {},
      },
    });
  }

  private async scheduleRetry(notificationId: string): Promise<void> {
    // In production, this would add to the queue with a delay
    setTimeout(() => {
      this.retryNotification(notificationId);
    }, 60000); // Retry after 1 minute
  }

  async markAsDelivered(notificationId: string): Promise<void> {
    await this.prisma.notification.update({
      where: { id: notificationId },
      data: {
        status: NotificationStatus.DELIVERED,
        deliveredAt: new Date(),
      },
    });

    await this.prisma.notificationEvent.create({
      data: {
        notificationId,
        event: 'delivered',
      },
    });
  }

  async markAsRead(notificationId: string): Promise<void> {
    await this.prisma.notification.update({
      where: { id: notificationId },
      data: {
        status: NotificationStatus.READ,
        readAt: new Date(),
      },
    });

    await this.prisma.notificationEvent.create({
      data: {
        notificationId,
        event: 'read',
      },
    });
  }
}