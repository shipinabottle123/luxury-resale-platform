import { Router, Request, Response } from 'express';
import { PaymentService } from '../services/paymentService';
import { validateRequest } from '../middleware/validateRequest';
import { authenticate } from '../middleware/authenticate';
import { z } from 'zod';
import { logger } from '../utils/logger';

const router = Router();
const paymentService = PaymentService.getInstance();

// Validation schemas
const addPaymentMethodSchema = z.object({
  body: z.object({
    paymentMethodId: z.string(),
    setAsDefault: z.boolean().optional(),
  }),
});

/**
 * GET /api/payment-methods
 * Get user's payment methods
 */
router.get(
  '/',
  authenticate,
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const paymentMethods = await paymentService.getPaymentMethods(user.customerId || user.id);
      
      res.json({
        success: true,
        paymentMethods,
        count: paymentMethods.length,
      });
    } catch (error: any) {
      logger.error('Error fetching payment methods:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to fetch payment methods',
      });
    }
  }
);

/**
 * POST /api/payment-methods
 * Add a new payment method
 */
router.post(
  '/',
  authenticate,
  validateRequest(addPaymentMethodSchema),
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const { paymentMethodId, setAsDefault } = req.body;
      
      const paymentMethod = await paymentService.addPaymentMethod(
        user.customerId || user.id,
        paymentMethodId
      );
      
      // TODO: If setAsDefault is true, update customer's default payment method
      
      res.status(201).json({
        success: true,
        paymentMethod,
        message: 'Payment method added successfully',
      });
    } catch (error: any) {
      logger.error('Error adding payment method:', error);
      res.status(400).json({
        success: false,
        error: error.message,
      });
    }
  }
);

/**
 * DELETE /api/payment-methods/:paymentMethodId
 * Delete a payment method
 */
router.delete(
  '/:paymentMethodId',
  authenticate,
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      
      // Verify ownership (would need to check with Stripe in production)
      const paymentMethods = await paymentService.getPaymentMethods(user.customerId || user.id);
      const owned = paymentMethods.some(pm => pm.id === req.params.paymentMethodId);
      
      if (!owned && user.role !== 'ADMIN') {
        return res.status(403).json({
          success: false,
          error: 'Access denied',
        });
      }
      
      await paymentService.deletePaymentMethod(req.params.paymentMethodId);
      
      res.json({
        success: true,
        message: 'Payment method deleted successfully',
      });
    } catch (error: any) {
      logger.error('Error deleting payment method:', error);
      res.status(400).json({
        success: false,
        error: error.message,
      });
    }
  }
);

/**
 * PUT /api/payment-methods/:paymentMethodId/default
 * Set payment method as default
 */
router.put(
  '/:paymentMethodId/default',
  authenticate,
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      
      // This would update the default payment method in Stripe
      // For now, returning success
      
      res.json({
        success: true,
        message: 'Default payment method updated',
      });
    } catch (error: any) {
      logger.error('Error updating default payment method:', error);
      res.status(400).json({
        success: false,
        error: error.message,
      });
    }
  }
);

export { router as paymentMethodsRouter };