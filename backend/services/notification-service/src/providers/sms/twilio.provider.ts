import twilio from 'twilio';
import { 
  SMSProviderInterface, 
  SMSOptions, 
  SMSResult 
} from '../../interfaces/notification.interface';
import { config } from '../../config';
import { logger } from '../../utils/logger';

export class TwilioProvider implements SMSProviderInterface {
  private client: twilio.Twilio | null = null;

  constructor() {
    if (config.sms.twilio.accountSid && config.sms.twilio.authToken) {
      this.client = twilio(
        config.sms.twilio.accountSid,
        config.sms.twilio.authToken
      );
    } else {
      logger.warn('Twilio credentials not configured');
    }
  }

  async send(options: SMSOptions): Promise<SMSResult> {
    try {
      if (!this.client) {
        throw new Error('Twilio client not initialized');
      }

      const message = await this.client.messages.create({
        body: options.body,
        from: options.from || config.sms.twilio.fromNumber,
        to: options.to,
      });

      logger.info('Twilio SMS sent', {
        to: options.to,
        messageId: message.sid,
        status: message.status,
      });

      return {
        success: true,
        messageId: message.sid,
      };
    } catch (error: any) {
      logger.error('Twilio send failed', {
        error: error.message,
        code: error.code,
        moreInfo: error.moreInfo,
      });

      return {
        success: false,
        error: error.message,
      };
    }
  }

  async sendBulk(options: SMSOptions[]): Promise<SMSResult[]> {
    // Twilio doesn't have native bulk sending
    // Send messages in parallel with rate limiting
    const results: Promise<SMSResult>[] = [];
    const batchSize = 10; // Send 10 at a time

    for (let i = 0; i < options.length; i += batchSize) {
      const batch = options.slice(i, i + batchSize);
      const batchPromises = batch.map(opt => this.send(opt));
      results.push(...batchPromises);
      
      // Wait between batches to avoid rate limiting
      if (i + batchSize < options.length) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    return Promise.all(results);
  }

  async verifyConnection(): Promise<boolean> {
    try {
      if (!this.client) {
        return false;
      }

      // Try to fetch account details to verify connection
      const account = await this.client.api.accounts(config.sms.twilio.accountSid).fetch();
      
      logger.info('Twilio connection verified', {
        accountSid: account.sid,
        status: account.status,
      });

      return account.status === 'active';
    } catch (error) {
      logger.error('Twilio connection verification failed', error);
      return false;
    }
  }

  // Additional Twilio-specific methods
  async getMessageStatus(messageId: string): Promise<string | null> {
    try {
      if (!this.client) {
        return null;
      }

      const message = await this.client.messages(messageId).fetch();
      return message.status;
    } catch (error) {
      logger.error('Failed to get message status', error);
      return null;
    }
  }

  async validatePhoneNumber(phoneNumber: string): Promise<boolean> {
    try {
      if (!this.client) {
        return false;
      }

      const lookup = await this.client.lookups.v2
        .phoneNumbers(phoneNumber)
        .fetch();

      return lookup.valid;
    } catch (error) {
      logger.error('Phone number validation failed', error);
      return false;
    }
  }
}