import { Router, Request, Response } from 'express';
import { PaymentService } from '../services/payment.service';
import { authenticate, authorize } from '../middleware/auth.middleware';
import { 
  validateRequest,
  createPaymentSchema,
  processPaymentSchema,
  refundPaymentSchema 
} from '../middleware/validation.middleware';
import { logger } from '../utils/logger';

const router = Router();
const paymentService = new PaymentService();

interface AuthRequest extends Request {
  user?: {
    userId: string;
    email: string;
    role: string;
  };
}

// Create a new payment
router.post(
  '/payments',
  authenticate,
  validateRequest(createPaymentSchema),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await paymentService.createPayment({
        ...req.body,
        userId: req.user!.userId,
      });

      if (result.success) {
        res.status(201).json(result);
      } else {
        res.status(400).json(result);
      }
    } catch (error) {
      logger.error('Payment creation error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Process/confirm a payment
router.post(
  '/payments/:transactionId/process',
  authenticate,
  validateRequest(processPaymentSchema),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await paymentService.processPayment({
        transactionId: req.params.transactionId,
        ...req.body,
      });

      if (result.success) {
        res.json(result);
      } else {
        res.status(400).json(result);
      }
    } catch (error) {
      logger.error('Payment processing error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Create a refund
router.post(
  '/payments/:transactionId/refund',
  authenticate,
  validateRequest(refundPaymentSchema),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await paymentService.createRefund({
        transactionId: req.params.transactionId,
        ...req.body,
      });

      if (result.success) {
        res.json(result);
      } else {
        res.status(400).json(result);
      }
    } catch (error) {
      logger.error('Refund creation error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Get transaction details
router.get(
  '/payments/:transactionId',
  authenticate,
  async (req: AuthRequest, res: Response) => {
    try {
      const transaction = await paymentService.getTransactionById(
        req.params.transactionId
      );

      if (!transaction) {
        res.status(404).json({ error: 'Transaction not found' });
        return;
      }

      // Verify user owns this transaction or is admin
      if (transaction.userId !== req.user!.userId && req.user!.role !== 'ADMIN') {
        res.status(403).json({ error: 'Access denied' });
        return;
      }

      res.json(transaction);
    } catch (error) {
      logger.error('Get transaction error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Get user's transactions
router.get(
  '/users/:userId/payments',
  authenticate,
  async (req: AuthRequest, res: Response) => {
    try {
      // Verify user is accessing their own transactions or is admin
      if (req.params.userId !== req.user!.userId && req.user!.role !== 'ADMIN') {
        res.status(403).json({ error: 'Access denied' });
        return;
      }

      const limit = parseInt(req.query.limit as string) || 10;
      const offset = parseInt(req.query.offset as string) || 0;

      const transactions = await paymentService.getUserTransactions(
        req.params.userId,
        limit,
        offset
      );

      res.json(transactions);
    } catch (error) {
      logger.error('Get user transactions error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Calculate fees for a transaction
router.post(
  '/payments/calculate-fees',
  authenticate,
  async (req: Request, res: Response) => {
    try {
      const { amount, provider } = req.body;

      if (!amount || !provider) {
        res.status(400).json({ error: 'Amount and provider required' });
        return;
      }

      const fees = await paymentService.calculatePlatformFees(amount, provider);
      res.json(fees);
    } catch (error) {
      logger.error('Fee calculation error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Admin: Get all transactions
router.get(
  '/admin/payments',
  authenticate,
  authorize('ADMIN'),
  async (req: Request, res: Response) => {
    try {
      // Implementation for admin to view all transactions
      res.json({ message: 'Admin payments endpoint' });
    } catch (error) {
      logger.error('Admin payments error', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

export default router;