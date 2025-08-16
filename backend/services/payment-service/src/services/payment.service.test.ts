import { PaymentService } from './payment.service';
import { PrismaClient, TransactionStatus, TransactionType, PaymentProvider } from '@prisma/client';
import { StripeProvider } from '../providers/stripe.provider';
import { IdempotencyService } from './idempotency.service';

jest.mock('../providers/stripe.provider');
jest.mock('./idempotency.service');

describe('PaymentService', () => {
  let paymentService: PaymentService;
  let mockPrisma: any;
  let mockStripeProvider: jest.Mocked<StripeProvider>;
  let mockIdempotencyService: jest.Mocked<IdempotencyService>;

  beforeEach(() => {
    paymentService = new PaymentService();
    
    // Get mocked instances
    mockPrisma = (paymentService as any).prisma;
    mockStripeProvider = (paymentService as any).stripeProvider as jest.Mocked<StripeProvider>;
    mockIdempotencyService = (paymentService as any).idempotencyService as jest.Mocked<IdempotencyService>;

    // Reset all mocks
    jest.clearAllMocks();
  });

  describe('createPayment', () => {
    const mockPaymentDto = {
      userId: 'user-123',
      amount: 100.50,
      currency: 'USD',
      provider: PaymentProvider.STRIPE,
      type: TransactionType.PAYMENT,
      metadata: { orderId: 'order-123' },
    };

    it('should create a payment successfully', async () => {
      const mockTransaction = {
        id: 'txn-123',
        ...mockPaymentDto,
        status: TransactionStatus.PENDING,
        createdAt: new Date(),
      };

      const mockPaymentIntent = {
        id: 'pi_123',
        client_secret: 'secret_123',
        amount: 10050,
        currency: 'usd',
        status: 'requires_payment_method',
      };

      mockIdempotencyService.checkIdempotency.mockResolvedValue(null);
      mockPrisma.transaction.create.mockResolvedValue(mockTransaction);
      mockStripeProvider.createPaymentIntent.mockResolvedValue(mockPaymentIntent);
      mockPrisma.transaction.update.mockResolvedValue({
        ...mockTransaction,
        status: TransactionStatus.PROCESSING,
        providerTransactionId: mockPaymentIntent.id,
      });

      const result = await paymentService.createPayment(mockPaymentDto);

      expect(result).toEqual({
        success: true,
        transactionId: mockTransaction.id,
        status: TransactionStatus.PROCESSING,
        requiresAction: true,
        clientSecret: mockPaymentIntent.client_secret,
      });

      expect(mockPrisma.transaction.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: mockPaymentDto.userId,
          amount: mockPaymentDto.amount,
          currency: mockPaymentDto.currency,
          status: TransactionStatus.PENDING,
          type: mockPaymentDto.type,
          provider: mockPaymentDto.provider,
        }),
      });

      expect(mockStripeProvider.createPaymentIntent).toHaveBeenCalledWith(
        mockPaymentDto.amount,
        mockPaymentDto.currency,
        expect.objectContaining({
          transactionId: mockTransaction.id,
          userId: mockPaymentDto.userId,
        })
      );
    });

    it('should handle idempotent requests', async () => {
      const idempotencyKey = 'idem-key-123';
      const existingTransactionId = 'existing-txn-123';
      
      const mockExistingTransaction = {
        id: existingTransactionId,
        status: TransactionStatus.COMPLETED,
      };

      mockIdempotencyService.checkIdempotency.mockResolvedValue(existingTransactionId);
      mockPrisma.transaction.findUnique.mockResolvedValue(mockExistingTransaction);

      const result = await paymentService.createPayment({
        ...mockPaymentDto,
        idempotencyKey,
      });

      expect(result).toEqual({
        success: true,
        transactionId: existingTransactionId,
        status: TransactionStatus.COMPLETED,
      });

      expect(mockPrisma.transaction.create).not.toHaveBeenCalled();
      expect(mockStripeProvider.createPaymentIntent).not.toHaveBeenCalled();
    });

    it('should handle payment creation failure', async () => {
      const error = new Error('Stripe API error');
      
      mockIdempotencyService.checkIdempotency.mockResolvedValue(null);
      mockPrisma.transaction.create.mockResolvedValue({
        id: 'txn-123',
        ...mockPaymentDto,
        status: TransactionStatus.PENDING,
      });
      mockStripeProvider.createPaymentIntent.mockRejectedValue(error);

      const result = await paymentService.createPayment(mockPaymentDto);

      expect(result).toEqual({
        success: false,
        error: 'Stripe API error',
      });
    });
  });

  describe('processPayment', () => {
    const mockProcessDto = {
      transactionId: 'txn-123',
      providerPaymentMethodId: 'pm_123',
    };

    it('should process a payment successfully', async () => {
      const mockTransaction = {
        id: mockProcessDto.transactionId,
        status: TransactionStatus.PROCESSING,
        provider: PaymentProvider.STRIPE,
        providerTransactionId: 'pi_123',
        amount: 100,
      };

      const mockConfirmedIntent = {
        id: 'pi_123',
        status: 'succeeded',
        amount: 10000,
      };

      mockPrisma.transaction.findUnique.mockResolvedValue(mockTransaction);
      mockStripeProvider.confirmPayment.mockResolvedValue(mockConfirmedIntent);
      mockPrisma.transaction.update.mockResolvedValue({
        ...mockTransaction,
        status: TransactionStatus.COMPLETED,
      });

      const result = await paymentService.processPayment(mockProcessDto);

      expect(result).toEqual({
        success: true,
        transactionId: mockProcessDto.transactionId,
        status: TransactionStatus.COMPLETED,
        error: undefined,
      });

      expect(mockStripeProvider.confirmPayment).toHaveBeenCalledWith(
        mockTransaction.providerTransactionId,
        mockProcessDto.providerPaymentMethodId
      );
    });

    it('should handle payment processing failure', async () => {
      const mockTransaction = {
        id: mockProcessDto.transactionId,
        status: TransactionStatus.PROCESSING,
        provider: PaymentProvider.STRIPE,
        providerTransactionId: 'pi_123',
      };

      const mockFailedIntent = {
        id: 'pi_123',
        status: 'failed',
        last_payment_error: {
          message: 'Card declined',
        },
      };

      mockPrisma.transaction.findUnique.mockResolvedValue(mockTransaction);
      mockStripeProvider.confirmPayment.mockResolvedValue(mockFailedIntent);
      mockPrisma.transaction.update.mockResolvedValue({
        ...mockTransaction,
        status: TransactionStatus.FAILED,
      });

      const result = await paymentService.processPayment(mockProcessDto);

      expect(result).toEqual({
        success: false,
        transactionId: mockProcessDto.transactionId,
        status: TransactionStatus.FAILED,
        error: 'Card declined',
      });
    });

    it('should reject processing for non-processing transactions', async () => {
      const mockTransaction = {
        id: mockProcessDto.transactionId,
        status: TransactionStatus.COMPLETED,
      };

      mockPrisma.transaction.findUnique.mockResolvedValue(mockTransaction);

      const result = await paymentService.processPayment(mockProcessDto);

      expect(result).toEqual({
        success: false,
        error: `Transaction cannot be processed in status: ${TransactionStatus.COMPLETED}`,
      });

      expect(mockStripeProvider.confirmPayment).not.toHaveBeenCalled();
    });
  });

  describe('createRefund', () => {
    const mockRefundDto = {
      transactionId: 'txn-123',
      amount: 50,
      reason: 'Customer request',
    };

    it('should create a full refund successfully', async () => {
      const mockTransaction = {
        id: mockRefundDto.transactionId,
        status: TransactionStatus.COMPLETED,
        provider: PaymentProvider.STRIPE,
        providerTransactionId: 'pi_123',
        amount: 100,
        currency: 'USD',
      };

      const mockRefund = {
        id: 'refund-123',
        transactionId: mockRefundDto.transactionId,
        amount: 100,
        currency: 'USD',
        status: 'PENDING',
      };

      const mockStripeRefund = {
        id: 'stripe-refund-123',
        status: 'succeeded',
        amount: 10000,
      };

      mockPrisma.transaction.findUnique.mockResolvedValue(mockTransaction);
      mockPrisma.refund.create.mockResolvedValue(mockRefund);
      mockStripeProvider.createRefund.mockResolvedValue(mockStripeRefund);
      mockPrisma.refund.update.mockResolvedValue({
        ...mockRefund,
        status: 'COMPLETED',
      });
      mockPrisma.transaction.update.mockResolvedValue({
        ...mockTransaction,
        status: TransactionStatus.REFUNDED,
      });

      const result = await paymentService.createRefund({
        transactionId: mockRefundDto.transactionId,
        reason: mockRefundDto.reason,
      });

      expect(result).toEqual({
        success: true,
        transactionId: mockRefundDto.transactionId,
        status: TransactionStatus.REFUNDED,
      });
    });

    it('should create a partial refund successfully', async () => {
      const mockTransaction = {
        id: mockRefundDto.transactionId,
        status: TransactionStatus.COMPLETED,
        provider: PaymentProvider.STRIPE,
        providerTransactionId: 'pi_123',
        amount: 100,
        currency: 'USD',
      };

      mockPrisma.transaction.findUnique.mockResolvedValue(mockTransaction);
      mockPrisma.refund.create.mockResolvedValue({
        id: 'refund-123',
        amount: mockRefundDto.amount,
      });
      mockStripeProvider.createRefund.mockResolvedValue({
        id: 'stripe-refund-123',
        status: 'succeeded',
      });
      mockPrisma.refund.update.mockResolvedValue({
        id: 'refund-123',
        status: 'COMPLETED',
      });
      mockPrisma.transaction.update.mockResolvedValue({
        ...mockTransaction,
        status: TransactionStatus.PARTIALLY_REFUNDED,
      });

      const result = await paymentService.createRefund(mockRefundDto);

      expect(result).toEqual({
        success: true,
        transactionId: mockRefundDto.transactionId,
        status: TransactionStatus.PARTIALLY_REFUNDED,
      });

      expect(mockStripeProvider.createRefund).toHaveBeenCalledWith(
        mockTransaction.providerTransactionId,
        mockRefundDto.amount
      );
    });

    it('should reject refund for non-completed transactions', async () => {
      const mockTransaction = {
        id: mockRefundDto.transactionId,
        status: TransactionStatus.PENDING,
      };

      mockPrisma.transaction.findUnique.mockResolvedValue(mockTransaction);

      const result = await paymentService.createRefund(mockRefundDto);

      expect(result).toEqual({
        success: false,
        error: 'Can only refund completed transactions',
      });

      expect(mockPrisma.refund.create).not.toHaveBeenCalled();
    });

    it('should reject refund exceeding transaction amount', async () => {
      const mockTransaction = {
        id: mockRefundDto.transactionId,
        status: TransactionStatus.COMPLETED,
        amount: 30,
      };

      mockPrisma.transaction.findUnique.mockResolvedValue(mockTransaction);

      const result = await paymentService.createRefund({
        ...mockRefundDto,
        amount: 50,
      });

      expect(result).toEqual({
        success: false,
        error: 'Refund amount exceeds transaction amount',
      });
    });
  });

  describe('calculatePlatformFees', () => {
    it('should calculate Stripe fees correctly', async () => {
      mockStripeProvider.calculateFees.mockReturnValue({
        stripeFee: 3.20,
        platformFee: 5.00,
        netAmount: 91.80,
      });

      const fees = await paymentService.calculatePlatformFees(100, PaymentProvider.STRIPE);

      expect(fees).toEqual({
        stripeFee: 3.20,
        platformFee: 5.00,
        netAmount: 91.80,
      });
    });

    it('should calculate PayPal fees correctly', async () => {
      const fees = await paymentService.calculatePlatformFees(100, PaymentProvider.PAYPAL);

      expect(fees.providerFee).toBeCloseTo(3.99, 2); // 3.49% + $0.49
      expect(fees.platformFee).toBeCloseTo(5.00, 2); // 5%
      expect(fees.netAmount).toBeCloseTo(91.01, 2);
    });
  });
});