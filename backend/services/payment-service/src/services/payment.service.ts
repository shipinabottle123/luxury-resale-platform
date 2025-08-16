import { PrismaClient, TransactionStatus, PaymentProvider } from '@prisma/client';
import { StripeProvider } from '../providers/stripe.provider';
import { 
  CreatePaymentDto, 
  ProcessPaymentDto, 
  RefundPaymentDto,
  PaymentResponse 
} from '../interfaces/payment.interface';
import { IdempotencyService } from './idempotency.service';
import { logger } from '../utils/logger';
import { v4 as uuidv4 } from 'uuid';

export class PaymentService {
  private prisma: PrismaClient;
  private stripeProvider: StripeProvider;
  private idempotencyService: IdempotencyService;

  constructor() {
    this.prisma = new PrismaClient();
    this.stripeProvider = new StripeProvider();
    this.idempotencyService = new IdempotencyService();
  }

  async createPayment(dto: CreatePaymentDto): Promise<PaymentResponse> {
    try {
      // Check idempotency if key provided
      if (dto.idempotencyKey) {
        const existingTransactionId = await this.idempotencyService.checkIdempotency(
          dto.idempotencyKey
        );
        
        if (existingTransactionId) {
          const transaction = await this.prisma.transaction.findUnique({
            where: { id: existingTransactionId }
          });
          
          return {
            success: true,
            transactionId: transaction!.id,
            status: transaction!.status,
          };
        }
      }

      // Create transaction record
      const transaction = await this.prisma.transaction.create({
        data: {
          userId: dto.userId,
          amount: dto.amount,
          currency: dto.currency || 'USD',
          status: TransactionStatus.PENDING,
          type: dto.type,
          provider: dto.provider,
          metadata: dto.metadata || {},
          idempotencyKey: dto.idempotencyKey,
        },
      });

      // Store idempotency key if provided
      if (dto.idempotencyKey) {
        await this.idempotencyService.setIdempotency(
          dto.idempotencyKey,
          transaction.id
        );
      }

      // Create payment intent based on provider
      let paymentIntent;
      let clientSecret;

      switch (dto.provider) {
        case PaymentProvider.STRIPE:
          const stripeIntent = await this.stripeProvider.createPaymentIntent(
            dto.amount,
            dto.currency || 'USD',
            {
              transactionId: transaction.id,
              userId: dto.userId,
              ...dto.metadata,
            }
          );
          
          paymentIntent = stripeIntent;
          clientSecret = stripeIntent.client_secret;

          // Update transaction with provider details
          await this.prisma.transaction.update({
            where: { id: transaction.id },
            data: {
              providerTransactionId: stripeIntent.id,
              status: TransactionStatus.PROCESSING,
            },
          });
          break;

        case PaymentProvider.PAYPAL:
          // PayPal implementation would go here
          logger.warn('PayPal provider not yet implemented');
          break;

        default:
          throw new Error(`Unsupported payment provider: ${dto.provider}`);
      }

      logger.info('Payment created', {
        transactionId: transaction.id,
        provider: dto.provider,
        amount: dto.amount,
      });

      return {
        success: true,
        transactionId: transaction.id,
        status: TransactionStatus.PROCESSING,
        requiresAction: true,
        clientSecret,
      };
    } catch (error) {
      logger.error('Failed to create payment', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Payment creation failed',
      };
    }
  }

  async processPayment(dto: ProcessPaymentDto): Promise<PaymentResponse> {
    try {
      const transaction = await this.prisma.transaction.findUnique({
        where: { id: dto.transactionId },
      });

      if (!transaction) {
        throw new Error('Transaction not found');
      }

      if (transaction.status !== TransactionStatus.PROCESSING) {
        return {
          success: false,
          error: `Transaction cannot be processed in status: ${transaction.status}`,
        };
      }

      // Process based on provider
      switch (transaction.provider) {
        case PaymentProvider.STRIPE:
          if (!transaction.providerTransactionId || !dto.providerPaymentMethodId) {
            throw new Error('Missing payment details');
          }

          const confirmedIntent = await this.stripeProvider.confirmPayment(
            transaction.providerTransactionId,
            dto.providerPaymentMethodId
          );

          const newStatus = confirmedIntent.status === 'succeeded'
            ? TransactionStatus.COMPLETED
            : TransactionStatus.FAILED;

          await this.prisma.transaction.update({
            where: { id: transaction.id },
            data: {
              status: newStatus,
              completedAt: newStatus === TransactionStatus.COMPLETED ? new Date() : null,
              errorMessage: confirmedIntent.status !== 'succeeded'
                ? confirmedIntent.last_payment_error?.message
                : null,
            },
          });

          return {
            success: newStatus === TransactionStatus.COMPLETED,
            transactionId: transaction.id,
            status: newStatus,
            error: confirmedIntent.last_payment_error?.message,
          };

        default:
          throw new Error(`Unsupported payment provider: ${transaction.provider}`);
      }
    } catch (error) {
      logger.error('Failed to process payment', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Payment processing failed',
      };
    }
  }

  async createRefund(dto: RefundPaymentDto): Promise<PaymentResponse> {
    try {
      const transaction = await this.prisma.transaction.findUnique({
        where: { id: dto.transactionId },
      });

      if (!transaction) {
        throw new Error('Transaction not found');
      }

      if (transaction.status !== TransactionStatus.COMPLETED) {
        throw new Error('Can only refund completed transactions');
      }

      // Calculate refund amount
      const refundAmount = dto.amount || Number(transaction.amount);
      
      if (refundAmount > Number(transaction.amount)) {
        throw new Error('Refund amount exceeds transaction amount');
      }

      // Create refund record
      const refund = await this.prisma.refund.create({
        data: {
          transactionId: transaction.id,
          amount: refundAmount,
          currency: transaction.currency,
          reason: dto.reason,
        },
      });

      // Process refund with provider
      switch (transaction.provider) {
        case PaymentProvider.STRIPE:
          if (!transaction.providerTransactionId) {
            throw new Error('Missing provider transaction ID');
          }

          const stripeRefund = await this.stripeProvider.createRefund(
            transaction.providerTransactionId,
            refundAmount
          );

          // Update refund record
          await this.prisma.refund.update({
            where: { id: refund.id },
            data: {
              providerRefundId: stripeRefund.id,
              status: stripeRefund.status === 'succeeded' ? 'COMPLETED' : 'FAILED',
              completedAt: stripeRefund.status === 'succeeded' ? new Date() : null,
            },
          });

          // Update transaction status
          const isFullRefund = refundAmount === Number(transaction.amount);
          await this.prisma.transaction.update({
            where: { id: transaction.id },
            data: {
              status: isFullRefund 
                ? TransactionStatus.REFUNDED 
                : TransactionStatus.PARTIALLY_REFUNDED,
            },
          });

          return {
            success: true,
            transactionId: transaction.id,
            status: isFullRefund 
              ? TransactionStatus.REFUNDED 
              : TransactionStatus.PARTIALLY_REFUNDED,
          };

        default:
          throw new Error(`Unsupported payment provider: ${transaction.provider}`);
      }
    } catch (error) {
      logger.error('Failed to create refund', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Refund creation failed',
      };
    }
  }

  async getTransactionById(transactionId: string) {
    return await this.prisma.transaction.findUnique({
      where: { id: transactionId },
      include: {
        paymentMethod: true,
        refunds: true,
      },
    });
  }

  async getUserTransactions(userId: string, limit: number = 10, offset: number = 0) {
    return await this.prisma.transaction.findMany({
      where: { userId },
      include: {
        refunds: true,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    });
  }

  async calculatePlatformFees(amount: number, provider: PaymentProvider) {
    switch (provider) {
      case PaymentProvider.STRIPE:
        return this.stripeProvider.calculateFees(amount);
      
      case PaymentProvider.PAYPAL:
        // PayPal fee calculation
        const paypalFee = (amount * 0.0349) + 0.49;
        const platformFee = amount * 0.05;
        return {
          providerFee: Math.round(paypalFee * 100) / 100,
          platformFee: Math.round(platformFee * 100) / 100,
          netAmount: Math.round((amount - paypalFee - platformFee) * 100) / 100,
        };
      
      default:
        throw new Error(`Unsupported provider: ${provider}`);
    }
  }
}