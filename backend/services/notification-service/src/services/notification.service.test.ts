import { NotificationService } from './notification.service';
import { 
  NotificationType, 
  NotificationChannel, 
  NotificationStatus,
  Priority 
} from '@prisma/client';
import { EmailService } from './email.service';
import { SMSService } from './sms.service';
import { TemplateService } from '../templates/template.service';

jest.mock('./email.service');
jest.mock('./sms.service');
jest.mock('../templates/template.service');

describe('NotificationService', () => {
  let notificationService: NotificationService;
  let mockPrisma: any;
  let mockEmailService: jest.Mocked<EmailService>;
  let mockSMSService: jest.Mocked<SMSService>;
  let mockTemplateService: jest.Mocked<TemplateService>;

  beforeEach(() => {
    notificationService = new NotificationService();
    
    // Get mocked instances
    mockPrisma = (notificationService as any).prisma;
    mockEmailService = (notificationService as any).emailService as jest.Mocked<EmailService>;
    mockSMSService = (notificationService as any).smsService as jest.Mocked<SMSService>;
    mockTemplateService = (notificationService as any).templateService as jest.Mocked<TemplateService>;

    // Setup default mocks
    mockPrisma.userPreference.findUnique.mockResolvedValue({
      userId: 'user-123',
      emailEnabled: true,
      smsEnabled: true,
      pushEnabled: true,
      timezone: 'UTC',
    });
  });

  describe('sendNotification', () => {
    const mockNotificationDto = {
      userId: 'user-123',
      type: NotificationType.PRICE_DROP,
      subject: 'Price Drop Alert',
      content: 'An item you are watching has dropped in price',
      priority: Priority.HIGH,
    };

    it('should send a notification via email successfully', async () => {
      const mockNotification = {
        id: 'notif-123',
        ...mockNotificationDto,
        channel: NotificationChannel.EMAIL,
        status: NotificationStatus.PENDING,
        createdAt: new Date(),
      };

      mockPrisma.notification.create.mockResolvedValue(mockNotification);
      mockPrisma.notification.findUnique.mockResolvedValue(mockNotification);
      mockTemplateService.renderTemplate.mockResolvedValue({
        subject: 'Price Drop Alert',
        html: '<h1>Price Drop!</h1>',
        text: 'Price Drop!',
      });
      mockEmailService.send.mockResolvedValue({
        success: true,
        messageId: 'email-123',
      });
      mockPrisma.notification.update.mockResolvedValue({
        ...mockNotification,
        status: NotificationStatus.SENT,
      });

      const result = await notificationService.sendNotification(mockNotificationDto);

      expect(result).toEqual({
        success: true,
        notificationId: mockNotification.id,
        status: NotificationStatus.PENDING,
        scheduledFor: undefined,
      });

      // Verify notification was created
      expect(mockPrisma.notification.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: mockNotificationDto.userId,
          type: mockNotificationDto.type,
          subject: mockNotificationDto.subject,
          content: mockNotificationDto.content,
        }),
      });
    });

    it('should send notifications via multiple channels', async () => {
      const dto = {
        ...mockNotificationDto,
        channel: [NotificationChannel.EMAIL, NotificationChannel.SMS],
      };

      mockPrisma.notification.create.mockImplementation((data) => 
        Promise.resolve({
          id: `notif-${Date.now()}`,
          ...data.data,
          status: NotificationStatus.PENDING,
        })
      );

      mockPrisma.notification.findUnique.mockResolvedValue({
        id: 'notif-123',
        status: NotificationStatus.PENDING,
        channel: NotificationChannel.EMAIL,
      });

      mockTemplateService.renderTemplate.mockResolvedValue({
        subject: 'Test',
        text: 'Test message',
      });

      mockEmailService.send.mockResolvedValue({
        success: true,
        messageId: 'email-123',
      });

      mockSMSService.send.mockResolvedValue({
        success: true,
        messageId: 'sms-123',
      });

      const result = await notificationService.sendNotification(dto);

      expect(result.success).toBe(true);
      expect(mockPrisma.notification.create).toHaveBeenCalledTimes(2);
    });

    it('should handle scheduled notifications', async () => {
      const scheduledDate = new Date(Date.now() + 3600000); // 1 hour from now
      const dto = {
        ...mockNotificationDto,
        scheduledFor: scheduledDate,
      };

      mockPrisma.notification.create.mockResolvedValue({
        id: 'notif-123',
        ...dto,
        channel: NotificationChannel.EMAIL,
        status: NotificationStatus.PENDING,
      });

      const result = await notificationService.sendNotification(dto);

      expect(result).toEqual({
        success: true,
        notificationId: 'notif-123',
        status: NotificationStatus.PENDING,
        scheduledFor: scheduledDate,
      });

      // Should not process immediately
      expect(mockEmailService.send).not.toHaveBeenCalled();
    });

    it('should respect user preferences', async () => {
      mockPrisma.userPreference.findUnique.mockResolvedValue({
        userId: 'user-123',
        emailEnabled: false,
        smsEnabled: true,
        pushEnabled: false,
        timezone: 'UTC',
      });

      const dto = {
        ...mockNotificationDto,
        channel: NotificationChannel.EMAIL,
      };

      const result = await notificationService.sendNotification(dto);

      expect(result).toEqual({
        success: false,
        error: 'No valid notification channels available',
      });
    });
  });

  describe('processNotification', () => {
    it('should process an email notification successfully', async () => {
      const mockNotification = {
        id: 'notif-123',
        userId: 'user-123',
        type: NotificationType.WELCOME,
        channel: NotificationChannel.EMAIL,
        status: NotificationStatus.PENDING,
        recipientEmail: 'user@example.com',
        subject: 'Welcome!',
        content: 'Welcome to our platform',
        templateId: null,
        templateData: {},
        retryCount: 0,
        maxRetries: 3,
      };

      mockPrisma.notification.findUnique.mockResolvedValue(mockNotification);
      mockEmailService.send.mockResolvedValue({
        success: true,
        messageId: 'email-123',
      });
      mockPrisma.notification.update.mockResolvedValue({
        ...mockNotification,
        status: NotificationStatus.SENT,
      });

      await notificationService.processNotification('notif-123');

      expect(mockEmailService.send).toHaveBeenCalledWith({
        to: 'user@example.com',
        subject: 'Welcome!',
        html: undefined,
        text: 'Welcome to our platform',
        metadata: { notificationId: 'notif-123' },
      });

      expect(mockPrisma.notification.update).toHaveBeenCalledWith({
        where: { id: 'notif-123' },
        data: expect.objectContaining({
          status: NotificationStatus.SENT,
          sentAt: expect.any(Date),
        }),
      });

      expect(mockPrisma.notificationEvent.create).toHaveBeenCalledWith({
        data: {
          notificationId: 'notif-123',
          event: 'sent',
          metadata: { messageId: 'email-123' },
        },
      });
    });

    it('should process an SMS notification successfully', async () => {
      const mockNotification = {
        id: 'notif-123',
        channel: NotificationChannel.SMS,
        status: NotificationStatus.PENDING,
        recipientPhone: '+1234567890',
        content: 'Your order has been shipped!',
        templateId: null,
        retryCount: 0,
        maxRetries: 3,
      };

      mockPrisma.notification.findUnique.mockResolvedValue(mockNotification);
      mockSMSService.send.mockResolvedValue({
        success: true,
        messageId: 'sms-123',
      });

      await notificationService.processNotification('notif-123');

      expect(mockSMSService.send).toHaveBeenCalledWith({
        to: '+1234567890',
        body: 'Your order has been shipped!',
        metadata: { notificationId: 'notif-123' },
      });
    });

    it('should handle notification processing failure and retry', async () => {
      const mockNotification = {
        id: 'notif-123',
        channel: NotificationChannel.EMAIL,
        status: NotificationStatus.PENDING,
        recipientEmail: 'user@example.com',
        content: 'Test',
        retryCount: 0,
        maxRetries: 3,
      };

      mockPrisma.notification.findUnique.mockResolvedValue(mockNotification);
      mockEmailService.send.mockResolvedValue({
        success: false,
        error: 'Connection timeout',
      });

      await notificationService.processNotification('notif-123');

      expect(mockPrisma.notification.update).toHaveBeenCalledWith({
        where: { id: 'notif-123' },
        data: expect.objectContaining({
          status: NotificationStatus.FAILED,
          failedAt: expect.any(Date),
          errorMessage: 'Connection timeout',
          retryCount: { increment: 1 },
        }),
      });

      expect(mockPrisma.notificationEvent.create).toHaveBeenCalledWith({
        data: {
          notificationId: 'notif-123',
          event: 'failed',
          metadata: { error: 'Connection timeout' },
        },
      });
    });

    it('should use template when templateId is provided', async () => {
      const mockNotification = {
        id: 'notif-123',
        channel: NotificationChannel.EMAIL,
        status: NotificationStatus.PENDING,
        recipientEmail: 'user@example.com',
        templateId: 'template-123',
        templateData: { name: 'John', amount: 100 },
        template: { id: 'template-123' },
        retryCount: 0,
        maxRetries: 3,
      };

      mockPrisma.notification.findUnique.mockResolvedValue(mockNotification);
      mockTemplateService.renderTemplate.mockResolvedValue({
        subject: 'Payment Received',
        html: '<h1>Thank you John!</h1>',
        text: 'Thank you John! Payment of $100 received.',
      });
      mockEmailService.send.mockResolvedValue({
        success: true,
        messageId: 'email-123',
      });

      await notificationService.processNotification('notif-123');

      expect(mockTemplateService.renderTemplate).toHaveBeenCalledWith(
        'template-123',
        NotificationChannel.EMAIL,
        { name: 'John', amount: 100 }
      );

      expect(mockEmailService.send).toHaveBeenCalledWith({
        to: 'user@example.com',
        subject: 'Payment Received',
        html: '<h1>Thank you John!</h1>',
        text: 'Thank you John! Payment of $100 received.',
        metadata: { notificationId: 'notif-123' },
      });
    });
  });

  describe('markAsDelivered', () => {
    it('should mark notification as delivered', async () => {
      await notificationService.markAsDelivered('notif-123');

      expect(mockPrisma.notification.update).toHaveBeenCalledWith({
        where: { id: 'notif-123' },
        data: {
          status: NotificationStatus.DELIVERED,
          deliveredAt: expect.any(Date),
        },
      });

      expect(mockPrisma.notificationEvent.create).toHaveBeenCalledWith({
        data: {
          notificationId: 'notif-123',
          event: 'delivered',
        },
      });
    });
  });

  describe('markAsRead', () => {
    it('should mark notification as read', async () => {
      await notificationService.markAsRead('notif-123');

      expect(mockPrisma.notification.update).toHaveBeenCalledWith({
        where: { id: 'notif-123' },
        data: {
          status: NotificationStatus.READ,
          readAt: expect.any(Date),
        },
      });

      expect(mockPrisma.notificationEvent.create).toHaveBeenCalledWith({
        data: {
          notificationId: 'notif-123',
          event: 'read',
        },
      });
    });
  });

  describe('sendBulkNotifications', () => {
    it('should send notifications to multiple users', async () => {
      const dto = {
        userIds: ['user-1', 'user-2', 'user-3'],
        type: NotificationType.SYSTEM_ANNOUNCEMENT,
        subject: 'System Update',
        content: 'We have updated our terms of service',
        priority: Priority.LOW,
      };

      mockPrisma.notification.create.mockImplementation((data) => 
        Promise.resolve({
          id: `notif-${Date.now()}`,
          ...data.data,
          status: NotificationStatus.PENDING,
        })
      );

      const results = await notificationService.sendBulkNotifications(dto);

      expect(results).toHaveLength(3);
      expect(results.every(r => r.success)).toBe(true);
    });
  });
});