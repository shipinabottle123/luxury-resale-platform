import { 
  SMSProviderInterface, 
  SMSOptions, 
  SMSResult 
} from '../interfaces/notification.interface';
import { TwilioProvider } from '../providers/sms/twilio.provider';
import { config } from '../config';
import { logger } from '../utils/logger';

export class SMSService {
  private provider: SMSProviderInterface;

  constructor() {
    // Select provider based on configuration
    switch (config.sms.provider) {
      case 'twilio':
      default:
        this.provider = new TwilioProvider();
        break;
    }

    this.verifyProvider();
  }

  private async verifyProvider() {
    try {
      const isConnected = await this.provider.verifyConnection();
      if (isConnected) {
        logger.info(`SMS provider connected: ${config.sms.provider}`);
      } else {
        logger.warn(`SMS provider connection failed: ${config.sms.provider}`);
      }
    } catch (error) {
      logger.error('Failed to verify SMS provider', error);
    }
  }

  async send(options: SMSOptions): Promise<SMSResult> {
    try {
      // Validate phone number format
      if (!this.isValidPhoneNumber(options.to)) {
        return {
          success: false,
          error: 'Invalid phone number format',
        };
      }

      // Check message length (SMS limit is 160 characters)
      if (options.body.length > 1600) {
        logger.warn('SMS message too long, will be split into multiple messages', {
          length: options.body.length,
        });
      }

      // Add opt-out message if not present
      if (!options.body.includes('STOP') && !options.body.includes('stop')) {
        options.body += '\n\nReply STOP to unsubscribe';
      }

      const result = await this.provider.send(options);

      if (result.success) {
        logger.info('SMS sent successfully', {
          to: this.maskPhoneNumber(options.to),
          messageId: result.messageId,
        });
      } else {
        logger.error('SMS send failed', {
          to: this.maskPhoneNumber(options.to),
          error: result.error,
        });
      }

      return result;
    } catch (error) {
      logger.error('SMS service error', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  async sendBulk(options: SMSOptions[]): Promise<SMSResult[]> {
    try {
      // Validate all phone numbers
      const validOptions = options.filter(opt => this.isValidPhoneNumber(opt.to));
      
      if (validOptions.length < options.length) {
        logger.warn('Some phone numbers were invalid and skipped', {
          total: options.length,
          valid: validOptions.length,
        });
      }

      // Add opt-out message to all
      const smsOptions = validOptions.map(opt => ({
        ...opt,
        body: opt.body.includes('STOP') || opt.body.includes('stop')
          ? opt.body
          : `${opt.body}\n\nReply STOP to unsubscribe`,
      }));

      const results = await this.provider.sendBulk(smsOptions);

      const successCount = results.filter(r => r.success).length;
      const failureCount = results.filter(r => !r.success).length;

      logger.info('Bulk SMS send completed', {
        total: results.length,
        success: successCount,
        failed: failureCount,
      });

      // Map back to include invalid numbers
      const finalResults: SMSResult[] = [];
      let validIndex = 0;
      
      for (const opt of options) {
        if (this.isValidPhoneNumber(opt.to)) {
          finalResults.push(results[validIndex++]);
        } else {
          finalResults.push({
            success: false,
            error: 'Invalid phone number format',
          });
        }
      }

      return finalResults;
    } catch (error) {
      logger.error('Bulk SMS service error', error);
      return options.map(() => ({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }));
    }
  }

  private isValidPhoneNumber(phone: string): boolean {
    // Basic validation for E.164 format
    // In production, use libphonenumber or provider's validation
    const e164Regex = /^\+[1-9]\d{1,14}$/;
    return e164Regex.test(phone);
  }

  private maskPhoneNumber(phone: string): string {
    // Mask phone number for logging (show only last 4 digits)
    if (phone.length <= 4) {
      return '****';
    }
    return '*'.repeat(phone.length - 4) + phone.slice(-4);
  }

  async validatePhoneNumber(phone: string): Promise<boolean> {
    try {
      // Use provider's validation if available
      if (this.provider instanceof TwilioProvider) {
        return await this.provider.validatePhoneNumber(phone);
      }
      
      // Fallback to basic validation
      return this.isValidPhoneNumber(phone);
    } catch (error) {
      logger.error('Phone validation error', error);
      return false;
    }
  }

  formatPhoneNumber(phone: string, countryCode: string = 'US'): string {
    // Basic formatting - in production, use libphonenumber
    // Remove all non-digit characters
    const digits = phone.replace(/\D/g, '');
    
    // Add country code if missing
    if (!phone.startsWith('+')) {
      switch (countryCode) {
        case 'US':
        case 'CA':
          return `+1${digits}`;
        case 'UK':
          return `+44${digits}`;
        default:
          return `+${digits}`;
      }
    }
    
    return phone;
  }
}