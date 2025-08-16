import { BaseWorker } from './baseWorker';
import { Job, queueManager } from '../queue/queueManager';
import { logger } from '../utils/logger';
import axios from 'axios';

interface PaymentJob {
  type: 'charge' | 'refund' | 'capture' | 'void' | 'subscription';
  paymentMethodId?: string;
  amount?: number;
  currency?: string;
  customerId?: string;
  orderId?: string;
  transactionId?: string;
  metadata?: any;
  idempotencyKey?: string;
}

interface PaymentResult {
  success: boolean;
  transactionId?: string;
  status: string;
  message?: string;
  details?: any;
}

export class PaymentWorker extends BaseWorker {
  private stripeApiUrl = 'https://api.stripe.com/v1';
  private paypalApiUrl = process.env.PAYPAL_MODE === 'sandbox' 
    ? 'https://api-m.sandbox.paypal.com'
    : 'https://api-m.paypal.com';

  constructor() {
    super({
      queueName: 'payment.process',
      concurrency: 3, // Limited concurrency for payment processing
      maxRetries: 2, // Fewer retries for payments to avoid duplicate charges
      timeout: 60000, // 1 minute timeout for payment operations
    });
  }

  async process(job: Job): Promise<void> {
    const paymentData = job.data as PaymentJob;

    // Validate payment data
    this.validatePaymentData(paymentData);

    // Process based on payment type
    let result: PaymentResult;
    
    switch (paymentData.type) {
      case 'charge':
        result = await this.processCharge(paymentData);
        break;
      case 'refund':
        result = await this.processRefund(paymentData);
        break;
      case 'capture':
        result = await this.processCaptureAuth(paymentData);
        break;
      case 'void':
        result = await this.processVoid(paymentData);
        break;
      case 'subscription':
        result = await this.processSubscription(paymentData);
        break;
      default:
        throw new Error(`Unknown payment type: ${paymentData.type}`);
    }

    // Handle result
    if (!result.success) {
      throw new Error(`Payment failed: ${result.message}`);
    }

    // Queue notification for successful payment
    await this.notifyPaymentSuccess(paymentData, result);

    // Update analytics
    await this.trackPaymentMetrics(paymentData, result);
  }

  private validatePaymentData(data: PaymentJob): void {
    if (!data.type) {
      throw new Error('Payment type is required');
    }

    if (data.type === 'charge') {
      if (!data.amount || data.amount <= 0) {
        throw new Error('Valid amount is required for charge');
      }
      if (!data.currency) {
        throw new Error('Currency is required for charge');
      }
      if (!data.paymentMethodId && !data.customerId) {
        throw new Error('Payment method or customer ID is required');
      }
    }

    if (data.type === 'refund' && !data.transactionId) {
      throw new Error('Transaction ID is required for refund');
    }
  }

  private async processCharge(data: PaymentJob): Promise<PaymentResult> {
    try {
      // Implement idempotency to prevent duplicate charges
      const idempotencyKey = data.idempotencyKey || this.generateIdempotencyKey(data);

      // Check if this charge was already processed
      const existingCharge = await this.checkExistingCharge(idempotencyKey);
      if (existingCharge) {
        return existingCharge;
      }

      // Simulate payment processing (replace with actual Stripe/PayPal integration)
      if (process.env.NODE_ENV === 'development') {
        // Simulate processing delay
        await new Promise(resolve => setTimeout(resolve, 1000));

        // Simulate different outcomes based on amount
        if (data.amount && data.amount > 10000) {
          // Simulate fraud detection for large amounts
          return {
            success: false,
            status: 'requires_review',
            message: 'Payment requires manual review',
            details: { reason: 'high_amount' },
          };
        }

        if (data.amount && data.amount === 666) {
          // Simulate declined payment
          return {
            success: false,
            status: 'declined',
            message: 'Card declined',
            details: { decline_code: 'insufficient_funds' },
          };
        }

        // Simulate successful charge
        return {
          success: true,
          transactionId: `ch_${Date.now()}_${Math.random().toString(36).substring(7)}`,
          status: 'succeeded',
          details: {
            amount: data.amount,
            currency: data.currency,
            customerId: data.customerId,
            orderId: data.orderId,
          },
        };
      }

      // Production Stripe implementation would go here
      // const charge = await stripe.charges.create({...});
      
      throw new Error('Production payment processing not implemented');
      
    } catch (error) {
      this.log('error', 'Charge processing failed', { error: error.message, data });
      throw error;
    }
  }

  private async processRefund(data: PaymentJob): Promise<PaymentResult> {
    try {
      // Validate refund eligibility
      const canRefund = await this.validateRefundEligibility(data.transactionId!);
      if (!canRefund) {
        return {
          success: false,
          status: 'failed',
          message: 'Transaction not eligible for refund',
        };
      }

      if (process.env.NODE_ENV === 'development') {
        // Simulate refund processing
        await new Promise(resolve => setTimeout(resolve, 800));

        return {
          success: true,
          transactionId: `re_${Date.now()}_${Math.random().toString(36).substring(7)}`,
          status: 'succeeded',
          details: {
            originalTransaction: data.transactionId,
            amount: data.amount,
          },
        };
      }

      // Production refund implementation
      throw new Error('Production refund processing not implemented');
      
    } catch (error) {
      this.log('error', 'Refund processing failed', { error: error.message, data });
      throw error;
    }
  }

  private async processCaptureAuth(data: PaymentJob): Promise<PaymentResult> {
    try {
      if (process.env.NODE_ENV === 'development') {
        // Simulate capture
        await new Promise(resolve => setTimeout(resolve, 500));

        return {
          success: true,
          transactionId: `cap_${Date.now()}`,
          status: 'captured',
        };
      }

      throw new Error('Production capture not implemented');
      
    } catch (error) {
      this.log('error', 'Capture failed', { error: error.message, data });
      throw error;
    }
  }

  private async processVoid(data: PaymentJob): Promise<PaymentResult> {
    try {
      if (process.env.NODE_ENV === 'development') {
        // Simulate void
        await new Promise(resolve => setTimeout(resolve, 500));

        return {
          success: true,
          transactionId: data.transactionId,
          status: 'voided',
        };
      }

      throw new Error('Production void not implemented');
      
    } catch (error) {
      this.log('error', 'Void failed', { error: error.message, data });
      throw error;
    }
  }

  private async processSubscription(data: PaymentJob): Promise<PaymentResult> {
    try {
      if (process.env.NODE_ENV === 'development') {
        // Simulate subscription creation
        await new Promise(resolve => setTimeout(resolve, 1200));

        return {
          success: true,
          transactionId: `sub_${Date.now()}_${Math.random().toString(36).substring(7)}`,
          status: 'active',
          details: {
            customerId: data.customerId,
            plan: data.metadata?.plan,
            interval: data.metadata?.interval || 'monthly',
          },
        };
      }

      throw new Error('Production subscription not implemented');
      
    } catch (error) {
      this.log('error', 'Subscription processing failed', { error: error.message, data });
      throw error;
    }
  }

  private generateIdempotencyKey(data: PaymentJob): string {
    return `${data.orderId || ''}_${data.amount}_${data.currency}_${Date.now()}`;
  }

  private async checkExistingCharge(idempotencyKey: string): Promise<PaymentResult | null> {
    // In production, check database or payment provider for existing charge
    // This prevents duplicate charges if job is retried
    return null;
  }

  private async validateRefundEligibility(transactionId: string): Promise<boolean> {
    // Check if transaction exists and is eligible for refund
    // Check time limits, refund policies, etc.
    return true; // Simplified for now
  }

  private async notifyPaymentSuccess(data: PaymentJob, result: PaymentResult): Promise<void> {
    // Queue email notification
    await queueManager.publish('email.send', {
      to: data.metadata?.customerEmail,
      subject: this.getEmailSubject(data.type),
      template: this.getEmailTemplate(data.type),
      data: {
        transactionId: result.transactionId,
        amount: data.amount,
        currency: data.currency,
        orderId: data.orderId,
        ...result.details,
      },
    });

    // Queue push notification
    if (data.metadata?.userId) {
      await queueManager.publish('notification.push', {
        userId: data.metadata.userId,
        type: `payment_${data.type}`,
        title: this.getNotificationTitle(data.type),
        message: this.getNotificationMessage(data.type, result),
        data: {
          transactionId: result.transactionId,
          orderId: data.orderId,
        },
      });
    }
  }

  private getEmailSubject(type: string): string {
    const subjects = {
      charge: 'Payment Confirmation',
      refund: 'Refund Processed',
      capture: 'Payment Captured',
      void: 'Payment Cancelled',
      subscription: 'Subscription Activated',
    };
    return subjects[type] || 'Payment Update';
  }

  private getEmailTemplate(type: string): string {
    const templates = {
      charge: 'order-confirmation',
      refund: 'refund-confirmation',
      capture: 'payment-captured',
      void: 'payment-cancelled',
      subscription: 'subscription-confirmation',
    };
    return templates[type] || 'payment-update';
  }

  private getNotificationTitle(type: string): string {
    const titles = {
      charge: 'Payment Successful',
      refund: 'Refund Issued',
      capture: 'Payment Captured',
      void: 'Payment Cancelled',
      subscription: 'Subscription Active',
    };
    return titles[type] || 'Payment Update';
  }

  private getNotificationMessage(type: string, result: PaymentResult): string {
    const messages = {
      charge: `Your payment has been processed successfully. Transaction ID: ${result.transactionId}`,
      refund: `Your refund has been issued. It may take 3-5 business days to appear in your account.`,
      capture: `Your payment authorization has been captured.`,
      void: `Your payment has been cancelled.`,
      subscription: `Your subscription is now active.`,
    };
    return messages[type] || 'Your payment has been updated.';
  }

  private async trackPaymentMetrics(data: PaymentJob, result: PaymentResult): Promise<void> {
    // Track payment metrics for analytics
    const metrics = {
      type: data.type,
      success: result.success,
      amount: data.amount,
      currency: data.currency,
      timestamp: new Date(),
    };

    // In production, send to analytics service
    this.log('debug', 'Payment metrics tracked', metrics);
  }
}

export class PaymentReconciliationWorker extends BaseWorker {
  constructor() {
    super({
      queueName: 'payment.reconcile',
      concurrency: 1, // Sequential processing for reconciliation
      maxRetries: 5,
      timeout: 300000, // 5 minutes
    });
  }

  async process(job: Job): Promise<void> {
    const { startDate, endDate, provider } = job.data;

    this.log('info', 'Starting payment reconciliation', {
      startDate,
      endDate,
      provider,
    });

    // Fetch transactions from payment provider
    const providerTransactions = await this.fetchProviderTransactions(
      startDate,
      endDate,
      provider
    );

    // Fetch transactions from database
    const dbTransactions = await this.fetchDatabaseTransactions(
      startDate,
      endDate,
      provider
    );

    // Compare and reconcile
    const discrepancies = await this.reconcileTransactions(
      providerTransactions,
      dbTransactions
    );

    if (discrepancies.length > 0) {
      // Report discrepancies
      await this.reportDiscrepancies(discrepancies);
    }

    this.log('info', 'Payment reconciliation completed', {
      provider,
      transactionsChecked: providerTransactions.length,
      discrepancies: discrepancies.length,
    });
  }

  private async fetchProviderTransactions(
    startDate: Date,
    endDate: Date,
    provider: string
  ): Promise<any[]> {
    // Fetch from Stripe/PayPal API
    return [];
  }

  private async fetchDatabaseTransactions(
    startDate: Date,
    endDate: Date,
    provider: string
  ): Promise<any[]> {
    // Fetch from database
    return [];
  }

  private async reconcileTransactions(
    providerTxns: any[],
    dbTxns: any[]
  ): Promise<any[]> {
    const discrepancies = [];
    
    // Compare transactions
    // Check for missing transactions, amount mismatches, status differences
    
    return discrepancies;
  }

  private async reportDiscrepancies(discrepancies: any[]): Promise<void> {
    // Send alert email to finance team
    await queueManager.publish('email.send', {
      to: process.env.FINANCE_TEAM_EMAIL,
      subject: 'Payment Reconciliation Discrepancies Found',
      template: 'reconciliation-alert',
      data: {
        discrepancies,
        timestamp: new Date(),
      },
    });
  }
}