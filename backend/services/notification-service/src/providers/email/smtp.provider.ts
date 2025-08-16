import nodemailer, { Transporter } from 'nodemailer';
import { 
  EmailProviderInterface, 
  EmailOptions, 
  EmailResult 
} from '../../interfaces/notification.interface';
import { config } from '../../config';
import { logger } from '../../utils/logger';

export class SMTPProvider implements EmailProviderInterface {
  private transporter: Transporter;

  constructor() {
    this.transporter = nodemailer.createTransporter({
      host: config.email.smtp.host || 'localhost',
      port: config.email.smtp.port || 587,
      secure: config.email.smtp.port === 465,
      auth: config.email.smtp.user ? {
        user: config.email.smtp.user,
        pass: config.email.smtp.pass,
      } : undefined,
    });
  }

  async send(options: EmailOptions): Promise<EmailResult> {
    try {
      const mailOptions = {
        from: options.from || config.email.from,
        to: options.to,
        subject: options.subject,
        text: options.text,
        html: options.html,
        replyTo: options.replyTo || config.email.replyTo,
        headers: options.headers,
        attachments: options.attachments?.map(att => ({
          filename: att.filename,
          content: att.content,
          contentType: att.contentType,
        })),
      };

      const info = await this.transporter.sendMail(mailOptions);
      
      logger.info('SMTP email sent', {
        to: options.to,
        subject: options.subject,
        messageId: info.messageId,
      });

      return {
        success: true,
        messageId: info.messageId,
      };
    } catch (error: any) {
      logger.error('SMTP send failed', {
        error: error.message,
        code: error.code,
      });

      return {
        success: false,
        error: error.message,
      };
    }
  }

  async sendBulk(options: EmailOptions[]): Promise<EmailResult[]> {
    // SMTP doesn't support bulk sending natively
    // Send emails sequentially to avoid overwhelming the server
    const results: EmailResult[] = [];
    
    for (const emailOptions of options) {
      const result = await this.send(emailOptions);
      results.push(result);
      
      // Small delay between sends to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    
    return results;
  }

  async verifyConnection(): Promise<boolean> {
    try {
      await this.transporter.verify();
      logger.info('SMTP connection verified');
      return true;
    } catch (error) {
      logger.error('SMTP connection verification failed', error);
      return false;
    }
  }
}