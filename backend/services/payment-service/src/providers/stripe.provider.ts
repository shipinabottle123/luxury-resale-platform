import Stripe from 'stripe';
import { config } from '../config';
import { PaymentProviderInterface } from '../interfaces/payment.interface';
import { logger } from '../utils/logger';

export class StripeProvider implements PaymentProviderInterface {
  private stripe: Stripe;

  constructor() {
    if (!config.stripe.secretKey) {
      logger.warn('Stripe secret key not configured - using test mode');
      // Use Stripe test key for development
      this.stripe = new Stripe('sk_test_placeholder', {
        apiVersion: '2023-10-16',
      });
    } else {
      this.stripe = new Stripe(config.stripe.secretKey, {
        apiVersion: '2023-10-16',
      });
    }
  }

  async createPaymentIntent(
    amount: number,
    currency: string = 'USD',
    metadata?: any
  ): Promise<Stripe.PaymentIntent> {
    try {
      const paymentIntent = await this.stripe.paymentIntents.create({
        amount: Math.round(amount * 100), // Convert to cents
        currency: currency.toLowerCase(),
        metadata: {
          ...metadata,
          platform: 'luxury_resale',
        },
        automatic_payment_methods: {
          enabled: true,
        },
      });

      logger.info('Stripe payment intent created', { 
        paymentIntentId: paymentIntent.id,
        amount,
        currency 
      });

      return paymentIntent;
    } catch (error) {
      logger.error('Failed to create Stripe payment intent', error);
      throw error;
    }
  }

  async confirmPayment(
    paymentIntentId: string,
    paymentMethodId: string
  ): Promise<Stripe.PaymentIntent> {
    try {
      const paymentIntent = await this.stripe.paymentIntents.confirm(
        paymentIntentId,
        {
          payment_method: paymentMethodId,
        }
      );

      logger.info('Stripe payment confirmed', { 
        paymentIntentId,
        status: paymentIntent.status 
      });

      return paymentIntent;
    } catch (error) {
      logger.error('Failed to confirm Stripe payment', error);
      throw error;
    }
  }

  async createRefund(
    chargeId: string,
    amount?: number
  ): Promise<Stripe.Refund> {
    try {
      const refundData: Stripe.RefundCreateParams = {
        charge: chargeId,
      };

      if (amount) {
        refundData.amount = Math.round(amount * 100);
      }

      const refund = await this.stripe.refunds.create(refundData);

      logger.info('Stripe refund created', { 
        refundId: refund.id,
        chargeId,
        amount 
      });

      return refund;
    } catch (error) {
      logger.error('Failed to create Stripe refund', error);
      throw error;
    }
  }

  async createPaymentMethod(token: string): Promise<Stripe.PaymentMethod> {
    try {
      // In production, token would come from Stripe Elements on frontend
      // For now, we'll create a payment method from a test token
      const paymentMethod = await this.stripe.paymentMethods.create({
        type: 'card',
        card: {
          token,
        },
      });

      logger.info('Stripe payment method created', { 
        paymentMethodId: paymentMethod.id 
      });

      return paymentMethod;
    } catch (error) {
      logger.error('Failed to create Stripe payment method', error);
      throw error;
    }
  }

  async attachPaymentMethodToCustomer(
    paymentMethodId: string,
    customerId: string
  ): Promise<Stripe.PaymentMethod> {
    try {
      const paymentMethod = await this.stripe.paymentMethods.attach(
        paymentMethodId,
        { customer: customerId }
      );

      logger.info('Payment method attached to customer', { 
        paymentMethodId,
        customerId 
      });

      return paymentMethod;
    } catch (error) {
      logger.error('Failed to attach payment method', error);
      throw error;
    }
  }

  async createCustomer(
    userId: string,
    email: string,
    metadata?: any
  ): Promise<Stripe.Customer> {
    try {
      const customer = await this.stripe.customers.create({
        email,
        metadata: {
          userId,
          ...metadata,
        },
      });

      logger.info('Stripe customer created', { 
        customerId: customer.id,
        userId 
      });

      return customer;
    } catch (error) {
      logger.error('Failed to create Stripe customer', error);
      throw error;
    }
  }

  verifyWebhookSignature(
    payload: string,
    signature: string
  ): boolean {
    try {
      if (!config.stripe.webhookSecret) {
        logger.warn('Webhook secret not configured');
        return false;
      }

      const event = this.stripe.webhooks.constructEvent(
        payload,
        signature,
        config.stripe.webhookSecret
      );

      return !!event;
    } catch (error) {
      logger.error('Invalid webhook signature', error);
      return false;
    }
  }

  async handleWebhookEvent(event: Stripe.Event): Promise<void> {
    logger.info('Processing Stripe webhook event', { 
      type: event.type,
      id: event.id 
    });

    switch (event.type) {
      case 'payment_intent.succeeded':
        await this.handlePaymentSuccess(event.data.object as Stripe.PaymentIntent);
        break;
      
      case 'payment_intent.payment_failed':
        await this.handlePaymentFailure(event.data.object as Stripe.PaymentIntent);
        break;
      
      case 'charge.refunded':
        await this.handleRefund(event.data.object as Stripe.Charge);
        break;
      
      default:
        logger.info('Unhandled webhook event type', { type: event.type });
    }
  }

  private async handlePaymentSuccess(paymentIntent: Stripe.PaymentIntent): Promise<void> {
    logger.info('Payment succeeded', { 
      paymentIntentId: paymentIntent.id,
      amount: paymentIntent.amount 
    });
    // Update transaction status in database
  }

  private async handlePaymentFailure(paymentIntent: Stripe.PaymentIntent): Promise<void> {
    logger.error('Payment failed', { 
      paymentIntentId: paymentIntent.id,
      error: paymentIntent.last_payment_error 
    });
    // Update transaction status in database
  }

  private async handleRefund(charge: Stripe.Charge): Promise<void> {
    logger.info('Charge refunded', { 
      chargeId: charge.id,
      refunded: charge.refunded,
      amountRefunded: charge.amount_refunded 
    });
    // Update refund status in database
  }

  // Calculate fees for a transaction
  calculateFees(amount: number): {
    stripeFee: number;
    platformFee: number;
    netAmount: number;
  } {
    const stripeFee = (amount * config.fees.stripe.percentage) + config.fees.stripe.fixed;
    const platformFee = amount * config.fees.platform;
    const netAmount = amount - stripeFee - platformFee;

    return {
      stripeFee: Math.round(stripeFee * 100) / 100,
      platformFee: Math.round(platformFee * 100) / 100,
      netAmount: Math.round(netAmount * 100) / 100,
    };
  }
}