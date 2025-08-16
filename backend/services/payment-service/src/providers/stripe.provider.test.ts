import { StripeProvider } from './stripe.provider';
import Stripe from 'stripe';
import { config } from '../config';

jest.mock('stripe');

describe('StripeProvider', () => {
  let stripeProvider: StripeProvider;
  let mockStripe: jest.Mocked<Stripe>;

  beforeEach(() => {
    stripeProvider = new StripeProvider();
    mockStripe = (stripeProvider as any).stripe;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createPaymentIntent', () => {
    it('should create a payment intent successfully', async () => {
      const mockPaymentIntent = {
        id: 'pi_test_123',
        amount: 10000,
        currency: 'usd',
        client_secret: 'pi_test_123_secret',
        status: 'requires_payment_method',
      };

      mockStripe.paymentIntents.create.mockResolvedValue(mockPaymentIntent as any);

      const result = await stripeProvider.createPaymentIntent(100, 'USD', {
        orderId: 'order-123',
      });

      expect(result).toEqual(mockPaymentIntent);
      expect(mockStripe.paymentIntents.create).toHaveBeenCalledWith({
        amount: 10000, // $100 in cents
        currency: 'usd',
        metadata: {
          orderId: 'order-123',
          platform: 'luxury_resale',
        },
        automatic_payment_methods: {
          enabled: true,
        },
      });
    });

    it('should handle errors when creating payment intent', async () => {
      const error = new Error('Stripe API error');
      mockStripe.paymentIntents.create.mockRejectedValue(error);

      await expect(
        stripeProvider.createPaymentIntent(100, 'USD')
      ).rejects.toThrow('Stripe API error');
    });
  });

  describe('confirmPayment', () => {
    it('should confirm a payment successfully', async () => {
      const mockConfirmedIntent = {
        id: 'pi_test_123',
        status: 'succeeded',
        amount: 10000,
      };

      mockStripe.paymentIntents.confirm.mockResolvedValue(mockConfirmedIntent as any);

      const result = await stripeProvider.confirmPayment('pi_test_123', 'pm_test_123');

      expect(result).toEqual(mockConfirmedIntent);
      expect(mockStripe.paymentIntents.confirm).toHaveBeenCalledWith(
        'pi_test_123',
        { payment_method: 'pm_test_123' }
      );
    });

    it('should handle payment confirmation failure', async () => {
      const mockFailedIntent = {
        id: 'pi_test_123',
        status: 'failed',
        last_payment_error: {
          message: 'Card declined',
        },
      };

      mockStripe.paymentIntents.confirm.mockResolvedValue(mockFailedIntent as any);

      const result = await stripeProvider.confirmPayment('pi_test_123', 'pm_test_123');

      expect(result).toEqual(mockFailedIntent);
      expect(result.status).toBe('failed');
    });
  });

  describe('createRefund', () => {
    it('should create a full refund successfully', async () => {
      const mockRefund = {
        id: 'refund_test_123',
        amount: 10000,
        status: 'succeeded',
        charge: 'ch_test_123',
      };

      mockStripe.refunds.create.mockResolvedValue(mockRefund as any);

      const result = await stripeProvider.createRefund('ch_test_123');

      expect(result).toEqual(mockRefund);
      expect(mockStripe.refunds.create).toHaveBeenCalledWith({
        charge: 'ch_test_123',
      });
    });

    it('should create a partial refund successfully', async () => {
      const mockRefund = {
        id: 'refund_test_123',
        amount: 5000,
        status: 'succeeded',
      };

      mockStripe.refunds.create.mockResolvedValue(mockRefund as any);

      const result = await stripeProvider.createRefund('ch_test_123', 50);

      expect(result).toEqual(mockRefund);
      expect(mockStripe.refunds.create).toHaveBeenCalledWith({
        charge: 'ch_test_123',
        amount: 5000,
      });
    });
  });

  describe('verifyWebhookSignature', () => {
    it('should verify a valid webhook signature', () => {
      const mockEvent = { id: 'evt_test_123', type: 'payment_intent.succeeded' };
      mockStripe.webhooks.constructEvent.mockReturnValue(mockEvent as any);

      config.stripe.webhookSecret = 'whsec_test_secret';
      const result = stripeProvider.verifyWebhookSignature('payload', 'signature');

      expect(result).toBe(true);
      expect(mockStripe.webhooks.constructEvent).toHaveBeenCalledWith(
        'payload',
        'signature',
        'whsec_test_secret'
      );
    });

    it('should reject an invalid webhook signature', () => {
      mockStripe.webhooks.constructEvent.mockImplementation(() => {
        throw new Error('Invalid signature');
      });

      config.stripe.webhookSecret = 'whsec_test_secret';
      const result = stripeProvider.verifyWebhookSignature('payload', 'invalid_sig');

      expect(result).toBe(false);
    });

    it('should return false when webhook secret is not configured', () => {
      config.stripe.webhookSecret = '';
      
      const result = stripeProvider.verifyWebhookSignature('payload', 'signature');

      expect(result).toBe(false);
      expect(mockStripe.webhooks.constructEvent).not.toHaveBeenCalled();
    });
  });

  describe('calculateFees', () => {
    it('should calculate fees correctly for a transaction', () => {
      const amount = 100;
      const fees = stripeProvider.calculateFees(amount);

      // Stripe fee: 2.9% + $0.30 = $3.20
      expect(fees.stripeFee).toBeCloseTo(3.20, 2);
      
      // Platform fee: 5% = $5.00
      expect(fees.platformFee).toBeCloseTo(5.00, 2);
      
      // Net amount: $100 - $3.20 - $5.00 = $91.80
      expect(fees.netAmount).toBeCloseTo(91.80, 2);
    });

    it('should handle small amounts correctly', () => {
      const amount = 1;
      const fees = stripeProvider.calculateFees(amount);

      // Stripe fee: 2.9% + $0.30 = $0.33
      expect(fees.stripeFee).toBeCloseTo(0.33, 2);
      
      // Platform fee: 5% = $0.05
      expect(fees.platformFee).toBeCloseTo(0.05, 2);
      
      // Net amount: $1 - $0.33 - $0.05 = $0.62
      expect(fees.netAmount).toBeCloseTo(0.62, 2);
    });

    it('should handle large amounts correctly', () => {
      const amount = 10000;
      const fees = stripeProvider.calculateFees(amount);

      // Stripe fee: 2.9% + $0.30 = $290.30
      expect(fees.stripeFee).toBeCloseTo(290.30, 2);
      
      // Platform fee: 5% = $500.00
      expect(fees.platformFee).toBeCloseTo(500.00, 2);
      
      // Net amount: $10000 - $290.30 - $500.00 = $9209.70
      expect(fees.netAmount).toBeCloseTo(9209.70, 2);
    });
  });

  describe('createCustomer', () => {
    it('should create a customer successfully', async () => {
      const mockCustomer = {
        id: 'cus_test_123',
        email: 'test@example.com',
        metadata: {
          userId: 'user-123',
        },
      };

      mockStripe.customers.create.mockResolvedValue(mockCustomer as any);

      const result = await stripeProvider.createCustomer(
        'user-123',
        'test@example.com',
        { source: 'web' }
      );

      expect(result).toEqual(mockCustomer);
      expect(mockStripe.customers.create).toHaveBeenCalledWith({
        email: 'test@example.com',
        metadata: {
          userId: 'user-123',
          source: 'web',
        },
      });
    });
  });

  describe('webhook event handling', () => {
    it('should handle payment_intent.succeeded event', async () => {
      const mockEvent = {
        type: 'payment_intent.succeeded',
        id: 'evt_test_123',
        data: {
          object: {
            id: 'pi_test_123',
            amount: 10000,
            status: 'succeeded',
          },
        },
      };

      await stripeProvider.handleWebhookEvent(mockEvent as any);

      // Verify the event was processed (check logs or side effects)
      // In a real implementation, this would update the database
    });

    it('should handle payment_intent.payment_failed event', async () => {
      const mockEvent = {
        type: 'payment_intent.payment_failed',
        id: 'evt_test_123',
        data: {
          object: {
            id: 'pi_test_123',
            last_payment_error: {
              message: 'Card declined',
            },
          },
        },
      };

      await stripeProvider.handleWebhookEvent(mockEvent as any);

      // Verify the failure was handled
    });

    it('should handle charge.refunded event', async () => {
      const mockEvent = {
        type: 'charge.refunded',
        id: 'evt_test_123',
        data: {
          object: {
            id: 'ch_test_123',
            refunded: true,
            amount_refunded: 5000,
          },
        },
      };

      await stripeProvider.handleWebhookEvent(mockEvent as any);

      // Verify the refund was processed
    });

    it('should handle unknown event types gracefully', async () => {
      const mockEvent = {
        type: 'unknown.event',
        id: 'evt_test_123',
        data: { object: {} },
      };

      await expect(
        stripeProvider.handleWebhookEvent(mockEvent as any)
      ).resolves.not.toThrow();
    });
  });
});