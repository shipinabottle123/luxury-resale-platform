import { PaymentWorker } from '../../../workers/src/workers/paymentWorker';
import { queueManager } from '../../../workers/src/queue/queueManager';
import { logger } from '../utils/logger';
import Stripe from 'stripe';
import { v4 as uuidv4 } from 'uuid';

export interface PaymentRequest {
  amount: number;
  currency: string;
  paymentMethodId?: string;
  customerId?: string;
  orderId: string;
  description?: string;
  metadata?: Record<string, any>;
  savePaymentMethod?: boolean;
  idempotencyKey?: string;
}

export interface RefundRequest {
  transactionId: string;
  amount?: number;
  reason?: 'duplicate' | 'fraudulent' | 'requested_by_customer' | 'other';
  metadata?: Record<string, any>;
}

export interface PaymentMethod {
  id: string;
  customerId: string;
  type: 'card' | 'bank_account' | 'paypal';
  last4?: string;
  brand?: string;
  expiryMonth?: number;
  expiryYear?: number;
  isDefault: boolean;
  metadata?: Record<string, any>;
}

export interface Transaction {
  id: string;
  orderId: string;
  customerId: string;
  amount: number;
  currency: string;
  status: 'pending' | 'processing' | 'succeeded' | 'failed' | 'refunded' | 'partially_refunded';
  paymentMethod: string;
  createdAt: Date;
  updatedAt: Date;
  metadata?: Record<string, any>;
  refunds?: Refund[];
}

export interface Refund {
  id: string;
  transactionId: string;
  amount: number;
  reason: string;
  status: 'pending' | 'succeeded' | 'failed';
  createdAt: Date;
}

/**
 * PaymentService - Handles all payment operations
 * Leverages existing PaymentWorker for async processing
 */
export class PaymentService {
  private static instance: PaymentService;
  private stripe: Stripe;
  private paymentWorker: PaymentWorker;
  private transactions: Map<string, Transaction> = new Map();

  private constructor() {
    this.stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
      apiVersion: '2024-11-20.acacia',
      typescript: true,
    });
    this.paymentWorker = new PaymentWorker();
  }

  static getInstance(): PaymentService {
    if (!PaymentService.instance) {
      PaymentService.instance = new PaymentService();
    }
    return PaymentService.instance;
  }

  async initialize(): Promise<void> {
    // Initialize worker connection
    await this.paymentWorker.start();
    logger.info('Payment service initialized with worker integration');
  }

  async shutdown(): Promise<void> {
    await this.paymentWorker.stop();
    logger.info('Payment service shut down');
  }

  /**
   * Process a payment - can be sync or async
   */
  async processPayment(request: PaymentRequest, async: boolean = false): Promise<Transaction> {
    const idempotencyKey = request.idempotencyKey || uuidv4();
    
    // Check for duplicate request
    const existing = this.transactions.get(idempotencyKey);
    if (existing) {
      logger.info(`Duplicate payment request detected: ${idempotencyKey}`);
      return existing;
    }

    // Create transaction record
    const transaction: Transaction = {
      id: `txn_${uuidv4()}`,
      orderId: request.orderId,
      customerId: request.customerId || 'guest',
      amount: request.amount,
      currency: request.currency,
      status: 'pending',
      paymentMethod: request.paymentMethodId || 'unknown',
      createdAt: new Date(),
      updatedAt: new Date(),
      metadata: request.metadata,
    };

    this.transactions.set(idempotencyKey, transaction);

    if (async) {
      // Queue for async processing using existing worker
      await queueManager.addJob('payment.process', {
        type: 'charge',
        amount: request.amount,
        currency: request.currency,
        paymentMethodId: request.paymentMethodId,
        customerId: request.customerId,
        orderId: request.orderId,
        metadata: request.metadata,
        idempotencyKey,
      });

      transaction.status = 'processing';
      return transaction;
    }

    // Process synchronously
    try {
      const intent = await this.stripe.paymentIntents.create({
        amount: Math.round(request.amount * 100), // Convert to cents
        currency: request.currency,
        payment_method: request.paymentMethodId,
        customer: request.customerId,
        description: request.description,
        metadata: {
          orderId: request.orderId,
          ...request.metadata,
        },
        confirm: true,
        return_url: process.env.PAYMENT_RETURN_URL || 'https://example.com/return',
      }, {
        idempotencyKey,
      });

      transaction.status = this.mapStripeStatus(intent.status);
      transaction.id = intent.id;
      transaction.updatedAt = new Date();

      return transaction;
    } catch (error: any) {
      logger.error('Payment processing failed:', error);
      transaction.status = 'failed';
      transaction.updatedAt = new Date();
      throw new Error(`Payment failed: ${error.message}`);
    }
  }

  /**
   * Process a refund
   */
  async processRefund(request: RefundRequest): Promise<Refund> {
    const refund: Refund = {
      id: `ref_${uuidv4()}`,
      transactionId: request.transactionId,
      amount: request.amount || 0,
      reason: request.reason || 'requested_by_customer',
      status: 'pending',
      createdAt: new Date(),
    };

    try {
      // Queue for async processing
      await queueManager.addJob('payment.process', {
        type: 'refund',
        transactionId: request.transactionId,
        amount: request.amount,
        metadata: {
          reason: request.reason,
          ...request.metadata,
        },
      });

      refund.status = 'pending';
      
      // Update transaction
      const transaction = this.transactions.get(request.transactionId);
      if (transaction) {
        if (!transaction.refunds) {
          transaction.refunds = [];
        }
        transaction.refunds.push(refund);
        transaction.status = 'partially_refunded';
      }

      return refund;
    } catch (error: any) {
      logger.error('Refund processing failed:', error);
      refund.status = 'failed';
      throw new Error(`Refund failed: ${error.message}`);
    }
  }

  /**
   * Get payment methods for a customer
   */
  async getPaymentMethods(customerId: string): Promise<PaymentMethod[]> {
    try {
      const paymentMethods = await this.stripe.paymentMethods.list({
        customer: customerId,
        type: 'card',
      });

      return paymentMethods.data.map(pm => ({
        id: pm.id,
        customerId: customerId,
        type: 'card' as const,
        last4: pm.card?.last4,
        brand: pm.card?.brand,
        expiryMonth: pm.card?.exp_month,
        expiryYear: pm.card?.exp_year,
        isDefault: false, // Would need to check customer's default
        metadata: pm.metadata,
      }));
    } catch (error: any) {
      logger.error('Failed to get payment methods:', error);
      throw new Error(`Failed to retrieve payment methods: ${error.message}`);
    }
  }

  /**
   * Add a new payment method
   */
  async addPaymentMethod(customerId: string, paymentMethodId: string): Promise<PaymentMethod> {
    try {
      const paymentMethod = await this.stripe.paymentMethods.attach(paymentMethodId, {
        customer: customerId,
      });

      return {
        id: paymentMethod.id,
        customerId: customerId,
        type: 'card',
        last4: paymentMethod.card?.last4,
        brand: paymentMethod.card?.brand,
        expiryMonth: paymentMethod.card?.exp_month,
        expiryYear: paymentMethod.card?.exp_year,
        isDefault: false,
        metadata: paymentMethod.metadata,
      };
    } catch (error: any) {
      logger.error('Failed to add payment method:', error);
      throw new Error(`Failed to add payment method: ${error.message}`);
    }
  }

  /**
   * Delete a payment method
   */
  async deletePaymentMethod(paymentMethodId: string): Promise<void> {
    try {
      await this.stripe.paymentMethods.detach(paymentMethodId);
    } catch (error: any) {
      logger.error('Failed to delete payment method:', error);
      throw new Error(`Failed to delete payment method: ${error.message}`);
    }
  }

  /**
   * Get transaction by ID
   */
  async getTransaction(transactionId: string): Promise<Transaction | null> {
    // Check local cache first
    const cached = Array.from(this.transactions.values()).find(t => t.id === transactionId);
    if (cached) return cached;

    // Fetch from Stripe
    try {
      const intent = await this.stripe.paymentIntents.retrieve(transactionId);
      
      return {
        id: intent.id,
        orderId: intent.metadata.orderId || '',
        customerId: intent.customer as string || '',
        amount: intent.amount / 100,
        currency: intent.currency,
        status: this.mapStripeStatus(intent.status),
        paymentMethod: intent.payment_method as string || '',
        createdAt: new Date(intent.created * 1000),
        updatedAt: new Date(),
        metadata: intent.metadata,
      };
    } catch (error: any) {
      logger.error('Failed to get transaction:', error);
      return null;
    }
  }

  /**
   * Get transactions for a customer
   */
  async getCustomerTransactions(customerId: string, limit: number = 10): Promise<Transaction[]> {
    try {
      const intents = await this.stripe.paymentIntents.list({
        customer: customerId,
        limit,
      });

      return intents.data.map(intent => ({
        id: intent.id,
        orderId: intent.metadata.orderId || '',
        customerId: customerId,
        amount: intent.amount / 100,
        currency: intent.currency,
        status: this.mapStripeStatus(intent.status),
        paymentMethod: intent.payment_method as string || '',
        createdAt: new Date(intent.created * 1000),
        updatedAt: new Date(),
        metadata: intent.metadata,
      }));
    } catch (error: any) {
      logger.error('Failed to get customer transactions:', error);
      return [];
    }
  }

  /**
   * Handle webhook event from Stripe
   */
  async handleWebhook(event: Stripe.Event): Promise<void> {
    logger.info(`Processing webhook event: ${event.type}`);

    switch (event.type) {
      case 'payment_intent.succeeded':
        await this.handlePaymentSuccess(event.data.object as Stripe.PaymentIntent);
        break;
      
      case 'payment_intent.payment_failed':
        await this.handlePaymentFailure(event.data.object as Stripe.PaymentIntent);
        break;
      
      case 'charge.refunded':
        await this.handleRefundCompleted(event.data.object as Stripe.Charge);
        break;
      
      default:
        logger.info(`Unhandled webhook event type: ${event.type}`);
    }
  }

  private async handlePaymentSuccess(intent: Stripe.PaymentIntent): Promise<void> {
    // Update transaction status
    const transaction = Array.from(this.transactions.values()).find(t => t.id === intent.id);
    if (transaction) {
      transaction.status = 'succeeded';
      transaction.updatedAt = new Date();
    }

    // Queue notification
    await queueManager.addJob('notification.send', {
      type: 'payment_success',
      customerId: intent.customer,
      data: {
        amount: intent.amount / 100,
        currency: intent.currency,
        orderId: intent.metadata.orderId,
      },
    });
  }

  private async handlePaymentFailure(intent: Stripe.PaymentIntent): Promise<void> {
    // Update transaction status
    const transaction = Array.from(this.transactions.values()).find(t => t.id === intent.id);
    if (transaction) {
      transaction.status = 'failed';
      transaction.updatedAt = new Date();
    }

    // Queue notification
    await queueManager.addJob('notification.send', {
      type: 'payment_failed',
      customerId: intent.customer,
      data: {
        amount: intent.amount / 100,
        currency: intent.currency,
        orderId: intent.metadata.orderId,
        error: intent.last_payment_error?.message,
      },
    });
  }

  private async handleRefundCompleted(charge: Stripe.Charge): Promise<void> {
    // Queue notification
    await queueManager.addJob('notification.send', {
      type: 'refund_completed',
      customerId: charge.customer,
      data: {
        amount: charge.amount_refunded / 100,
        currency: charge.currency,
        orderId: charge.metadata.orderId,
      },
    });
  }

  private mapStripeStatus(status: string): Transaction['status'] {
    switch (status) {
      case 'succeeded':
        return 'succeeded';
      case 'processing':
        return 'processing';
      case 'requires_payment_method':
      case 'requires_confirmation':
      case 'requires_action':
        return 'pending';
      case 'canceled':
      case 'failed':
        return 'failed';
      default:
        return 'pending';
    }
  }
}