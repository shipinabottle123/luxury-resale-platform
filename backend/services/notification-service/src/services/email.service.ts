import { 
  EmailProviderInterface, 
  EmailOptions, 
  EmailResult 
} from '../interfaces/notification.interface';
import { SendGridProvider } from '../providers/email/sendgrid.provider';
import { SMTPProvider } from '../providers/email/smtp.provider';
import { config } from '../config';
import { logger } from '../utils/logger';

export class EmailService {
  private provider: EmailProviderInterface;

  constructor() {
    // Select provider based on configuration
    switch (config.email.provider) {
      case 'sendgrid':
        this.provider = new SendGridProvider();
        break;
      case 'smtp':
      default:
        this.provider = new SMTPProvider();
        break;
    }

    this.verifyProvider();
  }

  private async verifyProvider() {
    try {
      const isConnected = await this.provider.verifyConnection();
      if (isConnected) {
        logger.info(`Email provider connected: ${config.email.provider}`);
      } else {
        logger.warn(`Email provider connection failed: ${config.email.provider}`);
      }
    } catch (error) {
      logger.error('Failed to verify email provider', error);
    }
  }

  async send(options: EmailOptions): Promise<EmailResult> {
    try {
      // Add default from and reply-to if not provided
      const emailOptions: EmailOptions = {
        ...options,
        from: options.from || config.email.from,
        replyTo: options.replyTo || config.email.replyTo,
      };

      // Add unsubscribe header
      if (!emailOptions.headers) {
        emailOptions.headers = {};
      }
      emailOptions.headers['List-Unsubscribe'] = this.generateUnsubscribeLink(
        options.metadata?.userId || 'unknown'
      );

      const result = await this.provider.send(emailOptions);

      if (result.success) {
        logger.info('Email sent successfully', {
          to: options.to,
          subject: options.subject,
          messageId: result.messageId,
        });
      } else {
        logger.error('Email send failed', {
          to: options.to,
          error: result.error,
        });
      }

      return result;
    } catch (error) {
      logger.error('Email service error', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  async sendBulk(options: EmailOptions[]): Promise<EmailResult[]> {
    try {
      // Add defaults to all emails
      const emailOptions = options.map(opt => ({
        ...opt,
        from: opt.from || config.email.from,
        replyTo: opt.replyTo || config.email.replyTo,
        headers: {
          ...opt.headers,
          'List-Unsubscribe': this.generateUnsubscribeLink(
            opt.metadata?.userId || 'unknown'
          ),
        },
      }));

      const results = await this.provider.sendBulk(emailOptions);

      const successCount = results.filter(r => r.success).length;
      const failureCount = results.filter(r => !r.success).length;

      logger.info('Bulk email send completed', {
        total: results.length,
        success: successCount,
        failed: failureCount,
      });

      return results;
    } catch (error) {
      logger.error('Bulk email service error', error);
      return options.map(() => ({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }));
    }
  }

  private generateUnsubscribeLink(userId: string): string {
    // Generate secure unsubscribe token
    const token = this.generateUnsubscribeToken(userId);
    return `<${config.services.frontend}/unsubscribe?token=${token}>`;
  }

  private generateUnsubscribeToken(userId: string): string {
    // In production, use proper JWT or encrypted token
    const crypto = require('crypto');
    const data = `${userId}:${Date.now()}`;
    const hash = crypto
      .createHmac('sha256', config.security.unsubscribeTokenSecret)
      .update(data)
      .digest('hex');
    return Buffer.from(`${data}:${hash}`).toString('base64url');
  }

  async validateUnsubscribeToken(token: string): Promise<string | null> {
    try {
      const decoded = Buffer.from(token, 'base64url').toString();
      const [userId, timestamp, hash] = decoded.split(':');
      
      // Verify hash
      const crypto = require('crypto');
      const expectedHash = crypto
        .createHmac('sha256', config.security.unsubscribeTokenSecret)
        .update(`${userId}:${timestamp}`)
        .digest('hex');

      if (hash !== expectedHash) {
        return null;
      }

      // Check if token is not expired (7 days)
      const tokenAge = Date.now() - parseInt(timestamp);
      if (tokenAge > 7 * 24 * 60 * 60 * 1000) {
        return null;
      }

      return userId;
    } catch (error) {
      logger.error('Invalid unsubscribe token', error);
      return null;
    }
  }
}