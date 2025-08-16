import { Router, Request, Response } from 'express';
import { PaymentService } from '../services/paymentService';
import { validateRequest } from '../middleware/validateRequest';
import { authenticate } from '../middleware/authenticate';
import { z } from 'zod';
import { logger } from '../utils/logger';

const router = Router();
const paymentService = PaymentService.getInstance();

// Validation schemas
const processPaymentSchema = z.object({
  body: z.object({
    amount: z.number().positive(),
    currency: z.string().length(3),
    paymentMethodId: z.string().optional(),
    customerId: z.string().optional(),
    orderId: z.string(),
    description: z.string().optional(),
    metadata: z.record(z.any()).optional(),
    savePaymentMethod: z.boolean().optional(),
    async: z.boolean().optional(),
  }),
});

const refundSchema = z.object({
  body: z.object({
    transactionId: z.string(),
    amount: z.number().positive().optional(),
    reason: z.enum(['duplicate', 'fraudulent', 'requested_by_customer', 'other']).optional(),
    metadata: z.record(z.any()).optional(),
  }),
});

/**
 * POST /api/payments
 * Process a new payment
 */
router.post(
  '/',
  authenticate,
  validateRequest(processPaymentSchema),
  async (req: Request, res: Response) => {
    try {
      const { async: isAsync = false, ...paymentData } = req.body;
      
      // Add customer ID from authenticated user if not provided
      if (!paymentData.customerId && (req as any).user) {
        paymentData.customerId = (req as any).user.id;
      }

      const transaction = await paymentService.processPayment(paymentData, isAsync);
      
      res.status(isAsync ? 202 : 200).json({
        success: true,
        transaction,
        message: isAsync ? 'Payment queued for processing' : 'Payment processed successfully',
      });
    } catch (error: any) {
      logger.error('Payment processing error:', error);
      res.status(400).json({
        success: false,
        error: error.message,
      });
    }
  }
);

/**
 * POST /api/payments/refund
 * Process a refund
 */
router.post(
  '/refund',
  authenticate,
  validateRequest(refundSchema),
  async (req: Request, res: Response) => {
    try {
      const refund = await paymentService.processRefund(req.body);
      
      res.json({
        success: true,
        refund,
        message: 'Refund initiated successfully',
      });
    } catch (error: any) {
      logger.error('Refund processing error:', error);
      res.status(400).json({
        success: false,
        error: error.message,
      });
    }
  }
);

/**
 * GET /api/payments/:transactionId
 * Get transaction details
 */
router.get(
  '/:transactionId',
  authenticate,
  async (req: Request, res: Response) => {
    try {
      const transaction = await paymentService.getTransaction(req.params.transactionId);
      
      if (!transaction) {
        return res.status(404).json({
          success: false,
          error: 'Transaction not found',
        });
      }

      // Verify user has access to this transaction
      const user = (req as any).user;
      if (user.role !== 'ADMIN' && transaction.customerId !== user.id) {
        return res.status(403).json({
          success: false,
          error: 'Access denied',
        });
      }

      res.json({
        success: true,
        transaction,
      });
    } catch (error: any) {
      logger.error('Error fetching transaction:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to fetch transaction',
      });
    }
  }
);

/**
 * GET /api/payments/customer/:customerId
 * Get customer transaction history
 */
router.get(
  '/customer/:customerId',
  authenticate,
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const customerId = req.params.customerId;
      
      // Verify user has access
      if (user.role !== 'ADMIN' && customerId !== user.id) {
        return res.status(403).json({
          success: false,
          error: 'Access denied',
        });
      }

      const limit = parseInt(req.query.limit as string) || 10;
      const transactions = await paymentService.getCustomerTransactions(customerId, limit);
      
      res.json({
        success: true,
        transactions,
        count: transactions.length,
      });
    } catch (error: any) {
      logger.error('Error fetching customer transactions:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to fetch transactions',
      });
    }
  }
);

/**
 * POST /api/payments/calculate-fee
 * Calculate payment processing fee
 */
router.post(
  '/calculate-fee',
  validateRequest(z.object({
    body: z.object({
      amount: z.number().positive(),
      paymentMethod: z.enum(['card', 'bank', 'paypal']),
    }),
  })),
  async (req: Request, res: Response) => {
    const { amount, paymentMethod } = req.body;
    
    // Fee calculation logic
    let feePercentage = 0;
    let fixedFee = 0;
    
    switch (paymentMethod) {
      case 'card':
        feePercentage = 0.029; // 2.9%
        fixedFee = 0.30; // $0.30
        break;
      case 'bank':
        feePercentage = 0.008; // 0.8%
        fixedFee = 0; // No fixed fee
        break;
      case 'paypal':
        feePercentage = 0.034; // 3.4%
        fixedFee = 0.49; // $0.49
        break;
    }
    
    const processingFee = (amount * feePercentage) + fixedFee;
    const totalAmount = amount + processingFee;
    
    res.json({
      success: true,
      breakdown: {
        subtotal: amount,
        processingFee: Math.round(processingFee * 100) / 100,
        total: Math.round(totalAmount * 100) / 100,
        feePercentage: feePercentage * 100,
        fixedFee,
      },
    });
  }
);

export { router as paymentsRouter };