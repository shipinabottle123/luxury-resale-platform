import { Router, Request, Response } from 'express';
import { authenticate, authorizeRole } from '../middleware/authenticate';
import { validateRequest } from '../middleware/validateRequest';
import { z } from 'zod';
import { logger } from '../utils/logger';
import Stripe from 'stripe';

const router = Router();
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
  apiVersion: '2024-11-20.acacia',
});

// Validation schemas
const createSubscriptionSchema = z.object({
  body: z.object({
    priceId: z.string(),
    customerId: z.string().optional(),
    paymentMethodId: z.string().optional(),
    trialDays: z.number().optional(),
    metadata: z.record(z.any()).optional(),
  }),
});

const cancelSubscriptionSchema = z.object({
  params: z.object({
    subscriptionId: z.string(),
  }),
  body: z.object({
    immediately: z.boolean().optional(),
    reason: z.string().optional(),
  }),
});

/**
 * GET /api/subscriptions/plans
 * Get available subscription plans
 */
router.get('/plans', async (req: Request, res: Response) => {
  try {
    // In production, fetch from Stripe
    const plans = [
      {
        id: 'basic',
        name: 'Basic',
        priceId: 'price_basic',
        amount: 999, // $9.99
        currency: 'usd',
        interval: 'month',
        features: [
          '100 searches per month',
          'Basic filters',
          'Email support',
        ],
      },
      {
        id: 'premium',
        name: 'Premium',
        priceId: 'price_premium',
        amount: 2999, // $29.99
        currency: 'usd',
        interval: 'month',
        features: [
          'Unlimited searches',
          'Advanced filters',
          'Price alerts',
          'Priority support',
          'API access',
        ],
      },
      {
        id: 'enterprise',
        name: 'Enterprise',
        priceId: 'price_enterprise',
        amount: 9999, // $99.99
        currency: 'usd',
        interval: 'month',
        features: [
          'Everything in Premium',
          'Custom integrations',
          'Dedicated support',
          'SLA guarantee',
          'White-label options',
        ],
      },
    ];

    res.json({
      success: true,
      plans,
    });
  } catch (error: any) {
    logger.error('Error fetching subscription plans:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch plans',
    });
  }
});

/**
 * POST /api/subscriptions
 * Create a new subscription
 */
router.post(
  '/',
  authenticate,
  validateRequest(createSubscriptionSchema),
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const { priceId, paymentMethodId, trialDays, metadata } = req.body;
      const customerId = req.body.customerId || user.customerId || user.id;

      // Create or get Stripe customer
      let stripeCustomer;
      try {
        stripeCustomer = await stripe.customers.retrieve(customerId);
      } catch {
        stripeCustomer = await stripe.customers.create({
          id: customerId,
          email: user.email,
          metadata: {
            userId: user.id,
          },
        });
      }

      // Attach payment method if provided
      if (paymentMethodId) {
        await stripe.paymentMethods.attach(paymentMethodId, {
          customer: stripeCustomer.id,
        });
        
        await stripe.customers.update(stripeCustomer.id, {
          invoice_settings: {
            default_payment_method: paymentMethodId,
          },
        });
      }

      // Create subscription
      const subscription = await stripe.subscriptions.create({
        customer: stripeCustomer.id,
        items: [{ price: priceId }],
        trial_period_days: trialDays,
        metadata: {
          userId: user.id,
          ...metadata,
        },
        payment_settings: {
          payment_method_types: ['card'],
          save_default_payment_method: 'on_subscription',
        },
        expand: ['latest_invoice.payment_intent'],
      });

      res.status(201).json({
        success: true,
        subscription: {
          id: subscription.id,
          status: subscription.status,
          currentPeriodEnd: new Date(subscription.current_period_end * 1000),
          trialEnd: subscription.trial_end ? new Date(subscription.trial_end * 1000) : null,
          cancelAtPeriodEnd: subscription.cancel_at_period_end,
        },
      });
    } catch (error: any) {
      logger.error('Subscription creation error:', error);
      res.status(400).json({
        success: false,
        error: error.message,
      });
    }
  }
);

/**
 * GET /api/subscriptions/:subscriptionId
 * Get subscription details
 */
router.get(
  '/:subscriptionId',
  authenticate,
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const subscription = await stripe.subscriptions.retrieve(req.params.subscriptionId);

      // Verify ownership
      if (subscription.metadata.userId !== user.id && user.role !== 'ADMIN') {
        return res.status(403).json({
          success: false,
          error: 'Access denied',
        });
      }

      res.json({
        success: true,
        subscription: {
          id: subscription.id,
          status: subscription.status,
          currentPeriodEnd: new Date(subscription.current_period_end * 1000),
          trialEnd: subscription.trial_end ? new Date(subscription.trial_end * 1000) : null,
          cancelAtPeriodEnd: subscription.cancel_at_period_end,
          items: subscription.items.data.map(item => ({
            id: item.id,
            priceId: item.price.id,
            quantity: item.quantity,
          })),
        },
      });
    } catch (error: any) {
      logger.error('Error fetching subscription:', error);
      res.status(404).json({
        success: false,
        error: 'Subscription not found',
      });
    }
  }
);

/**
 * PUT /api/subscriptions/:subscriptionId/cancel
 * Cancel a subscription
 */
router.put(
  '/:subscriptionId/cancel',
  authenticate,
  validateRequest(cancelSubscriptionSchema),
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const { immediately = false, reason } = req.body;
      
      const subscription = await stripe.subscriptions.retrieve(req.params.subscriptionId);

      // Verify ownership
      if (subscription.metadata.userId !== user.id && user.role !== 'ADMIN') {
        return res.status(403).json({
          success: false,
          error: 'Access denied',
        });
      }

      const canceled = immediately
        ? await stripe.subscriptions.cancel(subscription.id)
        : await stripe.subscriptions.update(subscription.id, {
            cancel_at_period_end: true,
            metadata: {
              ...subscription.metadata,
              cancelReason: reason,
            },
          });

      res.json({
        success: true,
        message: immediately 
          ? 'Subscription canceled immediately' 
          : 'Subscription will be canceled at period end',
        subscription: {
          id: canceled.id,
          status: canceled.status,
          canceledAt: canceled.canceled_at ? new Date(canceled.canceled_at * 1000) : null,
          cancelAtPeriodEnd: canceled.cancel_at_period_end,
          currentPeriodEnd: new Date(canceled.current_period_end * 1000),
        },
      });
    } catch (error: any) {
      logger.error('Subscription cancellation error:', error);
      res.status(400).json({
        success: false,
        error: error.message,
      });
    }
  }
);

/**
 * PUT /api/subscriptions/:subscriptionId/reactivate
 * Reactivate a canceled subscription
 */
router.put(
  '/:subscriptionId/reactivate',
  authenticate,
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const subscription = await stripe.subscriptions.retrieve(req.params.subscriptionId);

      // Verify ownership
      if (subscription.metadata.userId !== user.id && user.role !== 'ADMIN') {
        return res.status(403).json({
          success: false,
          error: 'Access denied',
        });
      }

      const reactivated = await stripe.subscriptions.update(subscription.id, {
        cancel_at_period_end: false,
      });

      res.json({
        success: true,
        message: 'Subscription reactivated',
        subscription: {
          id: reactivated.id,
          status: reactivated.status,
          cancelAtPeriodEnd: reactivated.cancel_at_period_end,
        },
      });
    } catch (error: any) {
      logger.error('Subscription reactivation error:', error);
      res.status(400).json({
        success: false,
        error: error.message,
      });
    }
  }
);

export { router as subscriptionsRouter };