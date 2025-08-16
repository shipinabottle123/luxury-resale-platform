import sgMail from '@sendgrid/mail';
import { 
  EmailProviderInterface, 
  EmailOptions, 
  EmailResult 
} from '../../interfaces/notification.interface';
import { config } from '../../config';
import { logger } from '../../utils/logger';

export class SendGridProvider implements EmailProviderInterface {
  constructor() {
    if (config.email.sendgrid.apiKey) {
      sgMail.setApiKey(config.email.sendgrid.apiKey);
    } else {
      logger.warn('SendGrid API key not configured');
    }
  }

  async send(options: EmailOptions): Promise<EmailResult> {
    try {
      const msg = {
        to: options.to,
        from: options.from || config.email.from,
        subject: options.subject,
        text: options.text,
        html: options.html,
        replyTo: options.replyTo || config.email.replyTo,
        headers: options.headers,
        attachments: options.attachments?.map(att => ({
          content: typeof att.content === 'string' ? att.content : att.content.toString('base64'),
          filename: att.filename,
          type: att.contentType,
        })),
      };

      const [response] = await sgMail.send(msg);
      
      logger.info('SendGrid email sent', {
        to: options.to,
        subject: options.subject,
        messageId: response.headers['x-message-id'],
      });

      return {
        success: true,
        messageId: response.headers['x-message-id'],
      };
    } catch (error: any) {
      logger.error('SendGrid send failed', {
        error: error.message,
        code: error.code,
        response: error.response?.body,
      });

      return {
        success: false,
        error: error.message,
      };
    }
  }

  async sendBulk(options: EmailOptions[]): Promise<EmailResult[]> {
    try {
      const messages = options.map(opt => ({
        to: opt.to,
        from: opt.from || config.email.from,
        subject: opt.subject,
        text: opt.text,
        html: opt.html,
        replyTo: opt.replyTo || config.email.replyTo,
        headers: opt.headers,
      }));

      const responses = await sgMail.send(messages);
      
      logger.info('SendGrid bulk email sent', {
        count: messages.length,
      });

      return responses.map((response: any) => ({
        success: true,
        messageId: response.headers['x-message-id'],
      }));
    } catch (error: any) {
      logger.error('SendGrid bulk send failed', error);

      return options.map(() => ({
        success: false,
        error: error.message,
      }));
    }
  }

  async verifyConnection(): Promise<boolean> {
    try {
      // SendGrid doesn't have a specific verify endpoint
      // We can try to get account details instead
      if (!config.email.sendgrid.apiKey) {
        return false;
      }
      
      return true;
    } catch (error) {
      logger.error('SendGrid connection verification failed', error);
      return false;
    }
  }
}