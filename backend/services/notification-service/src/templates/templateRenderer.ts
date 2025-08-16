import handlebars from 'handlebars';
import fs from 'fs/promises';
import path from 'path';
import { logger } from '../utils/logger';

// Register common helpers
handlebars.registerHelper('formatCurrency', (amount: number, currency: string = 'USD') => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(amount);
});

handlebars.registerHelper('formatDate', (date: Date) => {
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
});

// Template cache
const templateCache = new Map<string, handlebars.TemplateDelegate>();

/**
 * Default templates for common notifications
 */
const defaultTemplates: Record<string, string> = {
  'welcome-email': `
    <h1>Welcome to Luxury Resale, {{name}}!</h1>
    <p>We're excited to have you join our community of luxury fashion enthusiasts.</p>
    <p>Start exploring thousands of authenticated luxury items from top brands.</p>
    <a href="{{verificationLink}}" style="background: #000; color: #fff; padding: 12px 24px; text-decoration: none; display: inline-block;">Verify Your Email</a>
  `,
  
  'order-confirmation': `
    <h1>Order Confirmed!</h1>
    <p>Thank you for your order, {{customerName}}.</p>
    <p>Order #{{orderId}}</p>
    <p>Total: {{formatCurrency total currency}}</p>
    <p>We'll send you another email when your order ships.</p>
  `,
  
  'price-drop-alert': `
    <h1>Price Drop Alert!</h1>
    <p>Good news! An item you're watching has dropped in price.</p>
    <p><strong>{{itemTitle}}</strong></p>
    <p>Was: {{formatCurrency originalPrice currency}}</p>
    <p>Now: {{formatCurrency newPrice currency}}</p>
    <p>Savings: {{formatCurrency savings currency}}</p>
    <a href="{{itemLink}}">View Item</a>
  `,
  
  'payment-success': `
    <h1>Payment Successful</h1>
    <p>Your payment of {{formatCurrency amount currency}} has been processed successfully.</p>
    <p>Transaction ID: {{transactionId}}</p>
  `,
  
  'refund-processed': `
    <h1>Refund Processed</h1>
    <p>Your refund of {{formatCurrency amount currency}} has been processed.</p>
    <p>It may take 5-10 business days to appear in your account.</p>
  `,
  
  'new-arrivals': `
    <h1>New Arrivals Matching Your Style</h1>
    <p>We found {{count}} new items that match your preferences!</p>
    {{#each items}}
    <div style="margin: 20px 0;">
      <h3>{{this.title}}</h3>
      <p>{{this.brand}} - {{formatCurrency this.price this.currency}}</p>
      <a href="{{this.link}}">View Item</a>
    </div>
    {{/each}}
  `,
  
  'sms-verification': `Your verification code is {{code}}. It expires in 10 minutes.`,
  
  'sms-price-alert': `Price drop! {{item}} is now {{price}}. View: {{link}}`,
};

/**
 * Render a template with data
 */
export async function renderTemplate(
  templateName: string,
  data: Record<string, any>,
  format: 'html' | 'sms' = 'html'
): Promise<string> {
  try {
    // Get compiled template from cache or compile it
    let template = templateCache.get(templateName);
    
    if (!template) {
      // Try to load from file system first
      const templatePath = path.join(__dirname, `${templateName}.hbs`);
      let templateSource: string;
      
      try {
        templateSource = await fs.readFile(templatePath, 'utf-8');
      } catch {
        // Fall back to default template
        templateSource = defaultTemplates[templateName];
        if (!templateSource) {
          throw new Error(`Template not found: ${templateName}`);
        }
      }
      
      template = handlebars.compile(templateSource);
      templateCache.set(templateName, template);
    }
    
    // Render template with data
    const rendered = template(data);
    
    // If SMS format, strip HTML and limit length
    if (format === 'sms') {
      return rendered
        .replace(/<[^>]*>/g, '') // Strip HTML tags
        .replace(/\s+/g, ' ') // Normalize whitespace
        .trim()
        .substring(0, 160); // SMS length limit
    }
    
    return rendered;
  } catch (error) {
    logger.error(`Failed to render template ${templateName}:`, error);
    throw error;
  }
}

/**
 * Register a custom template
 */
export function registerTemplate(name: string, source: string): void {
  const template = handlebars.compile(source);
  templateCache.set(name, template);
  logger.info(`Template registered: ${name}`);
}

/**
 * Clear template cache
 */
export function clearTemplateCache(): void {
  templateCache.clear();
  logger.info('Template cache cleared');
}