import { 
  NotificationType, 
  NotificationChannel, 
  NotificationStatus,
  Priority 
} from '@prisma/client';

export interface SendNotificationDto {
  userId: string;
  type: NotificationType;
  channel?: NotificationChannel | NotificationChannel[];
  subject?: string;
  content?: string;
  templateId?: string;
  templateData?: Record<string, any>;
  priority?: Priority;
  scheduledFor?: Date;
  metadata?: Record<string, any>;
}

export interface BulkNotificationDto {
  userIds: string[];
  type: NotificationType;
  channel?: NotificationChannel | NotificationChannel[];
  subject?: string;
  content?: string;
  templateId?: string;
  templateData?: Record<string, any>;
  priority?: Priority;
  scheduledFor?: Date;
}

export interface NotificationRecipient {
  userId: string;
  email?: string;
  phone?: string;
  pushToken?: string;
  preferences?: UserNotificationPreferences;
}

export interface UserNotificationPreferences {
  emailEnabled: boolean;
  smsEnabled: boolean;
  pushEnabled: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  timezone: string;
  unsubscribedTypes?: NotificationType[];
}

export interface EmailProviderInterface {
  send(options: EmailOptions): Promise<EmailResult>;
  sendBulk(options: EmailOptions[]): Promise<EmailResult[]>;
  verifyConnection(): Promise<boolean>;
}

export interface EmailOptions {
  to: string;
  subject: string;
  html?: string;
  text: string;
  from?: string;
  replyTo?: string;
  attachments?: EmailAttachment[];
  headers?: Record<string, string>;
  metadata?: Record<string, any>;
}

export interface EmailAttachment {
  filename: string;
  content: Buffer | string;
  contentType?: string;
}

export interface EmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export interface SMSProviderInterface {
  send(options: SMSOptions): Promise<SMSResult>;
  sendBulk(options: SMSOptions[]): Promise<SMSResult[]>;
  verifyConnection(): Promise<boolean>;
}

export interface SMSOptions {
  to: string;
  body: string;
  from?: string;
  metadata?: Record<string, any>;
}

export interface SMSResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export interface PushProviderInterface {
  send(options: PushOptions): Promise<PushResult>;
  sendBulk(options: PushOptions[]): Promise<PushResult[]>;
  verifyConnection(): Promise<boolean>;
}

export interface PushOptions {
  token: string;
  title: string;
  body: string;
  data?: Record<string, any>;
  badge?: number;
  sound?: string;
  icon?: string;
  image?: string;
}

export interface PushResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export interface NotificationQueueJob {
  notificationId: string;
  type: 'send' | 'retry' | 'bulk';
  data: any;
  priority: Priority;
  delay?: number;
  attempts?: number;
}

export interface TemplateVariable {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'date' | 'array' | 'object';
  required: boolean;
  defaultValue?: any;
  description?: string;
}

export interface NotificationResponse {
  success: boolean;
  notificationId?: string;
  status?: NotificationStatus;
  error?: string;
  scheduledFor?: Date;
}