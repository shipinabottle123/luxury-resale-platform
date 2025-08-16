import { PaymentProvider, TransactionStatus, TransactionType } from '@prisma/client';

export interface CreatePaymentDto {
  userId: string;
  amount: number;
  currency?: string;
  provider: PaymentProvider;
  type: TransactionType;
  paymentMethodId?: string;
  metadata?: Record<string, any>;
  idempotencyKey?: string;
}

export interface ProcessPaymentDto {
  transactionId: string;
  providerPaymentMethodId?: string;
  savePaymentMethod?: boolean;
}

export interface RefundPaymentDto {
  transactionId: string;
  amount?: number; // Optional for partial refunds
  reason?: string;
}

export interface PaymentMethodDto {
  userId: string;
  provider: PaymentProvider;
  token: string; // Provider-specific token
  setAsDefault?: boolean;
}

export interface WebhookPayload {
  provider: PaymentProvider;
  eventType: string;
  eventId: string;
  data: any;
  signature?: string;
}

export interface PaymentResponse {
  success: boolean;
  transactionId?: string;
  status?: TransactionStatus;
  error?: string;
  requiresAction?: boolean;
  actionUrl?: string;
  clientSecret?: string;
}

export interface PaymentProviderInterface {
  createPaymentIntent(amount: number, currency: string, metadata?: any): Promise<any>;
  confirmPayment(paymentIntentId: string, paymentMethodId: string): Promise<any>;
  createRefund(chargeId: string, amount?: number): Promise<any>;
  createPaymentMethod(token: string): Promise<any>;
  verifyWebhookSignature(payload: string, signature: string): boolean;
  handleWebhookEvent(event: any): Promise<void>;
}

export interface IdempotencyService {
  checkIdempotency(key: string): Promise<string | null>;
  setIdempotency(key: string, transactionId: string): Promise<void>;
}