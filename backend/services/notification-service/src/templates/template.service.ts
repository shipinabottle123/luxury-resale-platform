import Handlebars from 'handlebars';
import mjml2html from 'mjml';
import { PrismaClient, NotificationType, NotificationChannel } from '@prisma/client';
import { logger } from '../utils/logger';
import { readFileSync } from 'fs';
import { join } from 'path';

export class TemplateService {
  private prisma: PrismaClient;
  private compiledTemplates: Map<string, Handlebars.TemplateDelegate> = new Map();

  constructor() {
    this.prisma = new PrismaClient();
    this.registerHelpers();
    this.loadDefaultTemplates();
  }

  private registerHelpers() {
    // Register useful Handlebars helpers
    Handlebars.registerHelper('formatCurrency', (amount: number, currency = 'USD') => {
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency,
      }).format(amount);
    });

    Handlebars.registerHelper('formatDate', (date: Date | string) => {
      return new Date(date).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    });

    Handlebars.registerHelper('formatTime', (date: Date | string) => {
      return new Date(date).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      });
    });

    Handlebars.registerHelper('eq', (a: any, b: any) => a === b);
    Handlebars.registerHelper('ne', (a: any, b: any) => a !== b);
    Handlebars.registerHelper('lt', (a: any, b: any) => a < b);
    Handlebars.registerHelper('gt', (a: any, b: any) => a > b);
    Handlebars.registerHelper('lte', (a: any, b: any) => a <= b);
    Handlebars.registerHelper('gte', (a: any, b: any) => a >= b);
  }

  private loadDefaultTemplates() {
    // Load and compile default templates
    // In production, these would be loaded from files or database
    this.compiledTemplates.set('welcome-email', Handlebars.compile(`
      <h1>Welcome to Luxury Resale, {{firstName}}!</h1>
      <p>We're excited to have you join our community of luxury fashion enthusiasts.</p>
      <p>Start exploring amazing deals from top resale platforms.</p>
      <a href="{{frontendUrl}}/browse">Start Shopping</a>
    `));

    this.compiledTemplates.set('price-drop-email', Handlebars.compile(`
      <h2>Price Drop Alert!</h2>
      <p>Good news! An item you're watching has dropped in price.</p>
      <div>
        <h3>{{itemName}}</h3>
        <p>Brand: {{brand}}</p>
        <p>Original Price: {{formatCurrency originalPrice}}</p>
        <p>New Price: {{formatCurrency newPrice}}</p>
        <p>You save: {{formatCurrency savings}} ({{percentOff}}% off)</p>
      </div>
      <a href="{{itemUrl}}">View Item</a>
    `));

    this.compiledTemplates.set('order-confirmation-sms', Handlebars.compile(
      `Your order #{{orderId}} has been confirmed! Total: {{formatCurrency total}}. Track: {{trackingUrl}}`
    ));
  }

  async renderTemplate(
    templateId: string,
    channel: NotificationChannel,
    data: Record<string, any>
  ): Promise<{ subject?: string; html?: string; text: string }> {
    try {
      // Try to get template from database
      const template = await this.prisma.notificationTemplate.findUnique({
        where: { id: templateId },
      });

      if (template) {
        const compiledSubject = template.subject 
          ? Handlebars.compile(template.subject)(data)
          : undefined;

        let html: string | undefined;
        let text: string;

        // Process MJML template if available
        if (template.mjmlTemplate && channel === 'EMAIL') {
          const mjmlResult = mjml2html(template.mjmlTemplate);
          if (mjmlResult.errors.length === 0) {
            const compiledMjml = Handlebars.compile(mjmlResult.html);
            html = compiledMjml(data);
          } else {
            logger.error('MJML compilation errors', { errors: mjmlResult.errors });
          }
        }

        // Process HTML template if no MJML or MJML failed
        if (!html && template.htmlTemplate && channel === 'EMAIL') {
          const compiledHtml = Handlebars.compile(template.htmlTemplate);
          html = compiledHtml(data);
        }

        // Always compile text template
        const compiledText = Handlebars.compile(template.textTemplate);
        text = compiledText(data);

        return {
          subject: compiledSubject,
          html,
          text,
        };
      }

      // Fallback to compiled templates
      const compiledTemplate = this.compiledTemplates.get(templateId);
      if (compiledTemplate) {
        const rendered = compiledTemplate(data);
        return {
          subject: data.subject || 'Notification from Luxury Resale',
          html: channel === 'EMAIL' ? rendered : undefined,
          text: this.stripHtml(rendered),
        };
      }

      // If no template found, return data as is
      return {
        subject: data.subject,
        html: channel === 'EMAIL' ? data.content : undefined,
        text: data.content || 'You have a new notification',
      };
    } catch (error) {
      logger.error('Template rendering failed', error);
      throw error;
    }
  }

  private stripHtml(html: string): string {
    return html.replace(/<[^>]*>/g, '').trim();
  }

  async createTemplate(
    name: string,
    type: NotificationType,
    channel: NotificationChannel,
    content: {
      subject?: string;
      htmlTemplate?: string;
      textTemplate: string;
      mjmlTemplate?: string;
      variables?: Array<{ name: string; type: string; required: boolean }>;
    }
  ) {
    try {
      // Validate MJML if provided
      if (content.mjmlTemplate) {
        const mjmlResult = mjml2html(content.mjmlTemplate);
        if (mjmlResult.errors.length > 0) {
          throw new Error(`MJML validation errors: ${JSON.stringify(mjmlResult.errors)}`);
        }
      }

      // Validate Handlebars templates
      if (content.subject) {
        Handlebars.compile(content.subject);
      }
      if (content.htmlTemplate) {
        Handlebars.compile(content.htmlTemplate);
      }
      Handlebars.compile(content.textTemplate);

      const template = await this.prisma.notificationTemplate.create({
        data: {
          name,
          type,
          channel,
          subject: content.subject,
          htmlTemplate: content.htmlTemplate,
          textTemplate: content.textTemplate,
          mjmlTemplate: content.mjmlTemplate,
          variables: content.variables || [],
        },
      });

      logger.info('Template created', { 
        templateId: template.id, 
        name, 
        type, 
        channel 
      });

      return template;
    } catch (error) {
      logger.error('Failed to create template', error);
      throw error;
    }
  }

  async updateTemplate(
    templateId: string,
    updates: Partial<{
      subject: string;
      htmlTemplate: string;
      textTemplate: string;
      mjmlTemplate: string;
      variables: any;
      isActive: boolean;
    }>
  ) {
    try {
      // Validate templates if provided
      if (updates.mjmlTemplate) {
        const mjmlResult = mjml2html(updates.mjmlTemplate);
        if (mjmlResult.errors.length > 0) {
          throw new Error(`MJML validation errors: ${JSON.stringify(mjmlResult.errors)}`);
        }
      }

      if (updates.subject) {
        Handlebars.compile(updates.subject);
      }
      if (updates.htmlTemplate) {
        Handlebars.compile(updates.htmlTemplate);
      }
      if (updates.textTemplate) {
        Handlebars.compile(updates.textTemplate);
      }

      const template = await this.prisma.notificationTemplate.update({
        where: { id: templateId },
        data: updates,
      });

      logger.info('Template updated', { templateId });

      return template;
    } catch (error) {
      logger.error('Failed to update template', error);
      throw error;
    }
  }

  async getTemplate(templateId: string) {
    return await this.prisma.notificationTemplate.findUnique({
      where: { id: templateId },
    });
  }

  async listTemplates(
    filters?: {
      type?: NotificationType;
      channel?: NotificationChannel;
      isActive?: boolean;
    }
  ) {
    return await this.prisma.notificationTemplate.findMany({
      where: filters,
      orderBy: { createdAt: 'desc' },
    });
  }
}