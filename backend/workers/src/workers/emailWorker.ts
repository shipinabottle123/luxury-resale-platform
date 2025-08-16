import nodemailer from 'nodemailer';
import handlebars from 'handlebars';
import { BaseWorker } from './baseWorker';
import { Job } from '../queue/queueManager';
import { config } from '../config';
import { logger } from '../utils/logger';
import fs from 'fs/promises';
import path from 'path';

interface EmailJob {
  to: string | string[];
  subject: string;
  template?: string;
  html?: string;
  text?: string;
  data?: any;
  attachments?: any[];
  cc?: string | string[];
  bcc?: string | string[];
  replyTo?: string;
}

export class EmailWorker extends BaseWorker {
  private transporter: nodemailer.Transporter;
  private templates: Map<string, handlebars.TemplateDelegate> = new Map();

  constructor() {
    super({
      queueName: 'email.send',
      concurrency: 5,
      maxRetries: 3,
      timeout: 30000,
    });

    this.transporter = nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_PORT === 465,
      auth: {
        user: config.SMTP_USER,
        pass: config.SMTP_PASS,
      },
    });

    this.loadTemplates();
  }

  async start(): Promise<void> {
    // Verify SMTP connection
    try {
      await this.transporter.verify();
      logger.info('Email transporter verified successfully');
    } catch (error) {
      logger.error('Email transporter verification failed:', error);
      if (config.NODE_ENV === 'production') {
        throw error;
      }
    }

    await super.start();
  }

  async process(job: Job): Promise<void> {
    const emailData = job.data as EmailJob;

    // Validate email data
    if (!emailData.to || !emailData.subject) {
      throw new Error('Missing required email fields: to, subject');
    }

    // Prepare email content
    let html = emailData.html;
    let text = emailData.text;

    if (emailData.template) {
      const rendered = await this.renderTemplate(emailData.template, emailData.data || {});
      html = rendered.html;
      text = rendered.text;
    }

    // Prepare mail options
    const mailOptions: nodemailer.SendMailOptions = {
      from: config.EMAIL_FROM,
      to: Array.isArray(emailData.to) ? emailData.to.join(', ') : emailData.to,
      subject: emailData.subject,
      html,
      text,
      attachments: emailData.attachments,
      cc: emailData.cc,
      bcc: emailData.bcc,
      replyTo: emailData.replyTo,
    };

    // Send email
    if (config.NODE_ENV === 'development') {
      // Log email in development instead of sending
      this.log('info', 'Email (dev mode):', {
        to: mailOptions.to,
        subject: mailOptions.subject,
        preview: text?.substring(0, 100),
      });
    } else {
      const info = await this.transporter.sendMail(mailOptions);
      
      this.log('info', 'Email sent successfully', {
        messageId: info.messageId,
        to: mailOptions.to,
        subject: mailOptions.subject,
      });
    }

    // Track email sent
    await this.trackEmailSent(emailData);
  }

  private async loadTemplates(): Promise<void> {
    const templatesDir = path.join(__dirname, '../../templates');
    
    const templates = {
      'welcome': 'welcome.hbs',
      'verification': 'verification.hbs',
      'password-reset': 'password-reset.hbs',
      'order-confirmation': 'order-confirmation.hbs',
      'shipping-notification': 'shipping-notification.hbs',
      'price-alert': 'price-alert.hbs',
      'newsletter': 'newsletter.hbs',
    };

    for (const [name, file] of Object.entries(templates)) {
      try {
        const templatePath = path.join(templatesDir, file);
        const templateContent = await fs.readFile(templatePath, 'utf-8');
        this.templates.set(name, handlebars.compile(templateContent));
        logger.info(`Email template loaded: ${name}`);
      } catch (error) {
        logger.warn(`Failed to load template ${name}:`, error);
        // Create default template
        this.templates.set(name, handlebars.compile(this.getDefaultTemplate()));
      }
    }

    // Register Handlebars helpers
    this.registerHandlebarsHelpers();
  }

  private registerHandlebarsHelpers(): void {
    handlebars.registerHelper('formatPrice', (price: number) => {
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
      }).format(price);
    });

    handlebars.registerHelper('formatDate', (date: Date) => {
      return new Date(date).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    });

    handlebars.registerHelper('if_eq', function(a: any, b: any, options: any) {
      if (a === b) {
        return options.fn(this);
      }
      return options.inverse(this);
    });
  }

  private async renderTemplate(
    templateName: string,
    data: any
  ): Promise<{ html: string; text: string }> {
    const template = this.templates.get(templateName);
    
    if (!template) {
      throw new Error(`Template not found: ${templateName}`);
    }

    const html = template({
      ...data,
      appName: 'Luxury Resale',
      appUrl: process.env.FRONTEND_URL || 'https://luxuryresale.com',
      year: new Date().getFullYear(),
    });

    // Generate text version from HTML (simplified)
    const text = html
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    return { html, text };
  }

  private getDefaultTemplate(): string {
    return `
      <!DOCTYPE html>
      <html>
        <head>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: #000; color: #fff; padding: 20px; text-align: center; }
            .content { padding: 20px; background: #f9f9f9; }
            .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>{{appName}}</h1>
            </div>
            <div class="content">
              {{#if title}}<h2>{{title}}</h2>{{/if}}
              {{#if message}}<p>{{message}}</p>{{/if}}
              {{#if content}}{{{content}}}{{/if}}
            </div>
            <div class="footer">
              <p>&copy; {{year}} {{appName}}. All rights reserved.</p>
            </div>
          </div>
        </body>
      </html>
    `;
  }

  private async trackEmailSent(emailData: EmailJob): Promise<void> {
    // In production, this would track email metrics
    // Could integrate with SendGrid, Mailgun, or custom analytics
    this.log('debug', 'Email tracked', {
      to: emailData.to,
      template: emailData.template,
      timestamp: new Date(),
    });
  }
}

export class BatchEmailWorker extends BaseWorker {
  private emailWorker: EmailWorker;

  constructor() {
    super({
      queueName: 'email.batch',
      concurrency: 2,
      maxRetries: 3,
      timeout: 300000, // 5 minutes for batch
    });

    this.emailWorker = new EmailWorker();
  }

  async process(job: Job): Promise<void> {
    const { emails, template, subject, baseData } = job.data;

    if (!Array.isArray(emails) || emails.length === 0) {
      throw new Error('No emails provided for batch send');
    }

    this.log('info', `Processing batch email to ${emails.length} recipients`);

    const batchSize = 50;
    const batches = [];
    
    for (let i = 0; i < emails.length; i += batchSize) {
      batches.push(emails.slice(i, i + batchSize));
    }

    for (const batch of batches) {
      await Promise.all(
        batch.map(async (recipient: any) => {
          try {
            const emailData = {
              to: recipient.email || recipient,
              subject,
              template,
              data: {
                ...baseData,
                ...recipient,
              },
            };

            await this.emailWorker.process({
              ...job,
              data: emailData,
            });
          } catch (error) {
            this.log('error', `Failed to send to ${recipient.email || recipient}:`, error);
          }
        })
      );

      // Rate limit between batches
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    this.log('info', `Batch email completed: ${emails.length} recipients`);
  }
}