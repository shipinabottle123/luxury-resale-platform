import { Router, Request, Response } from 'express';
import Stripe from 'stripe';
import { PaymentService } from '../services/paymentService';
import { logger } from '../utils/logger';

const router = Router();
const paymentService = PaymentService.getInstance();
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
  apiVersion: '2024-11-20.acacia',
});

/**
 * POST /webhooks/stripe
 * Handle Stripe webhook events
 */
router.post('/stripe', async (req: Request, res: Response) => {
  const sig = req.headers['stripe-signature'] as string;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    logger.error('Stripe webhook secret not configured');
    return res.status(500).json({ error: 'Webhook configuration error' });
  }

  let event: Stripe.Event;

  try {
    // Verify webhook signature
    event = stripe.webhooks.constructEvent(
      req.body,
      sig,
      webhookSecret
    );
  } catch (error: any) {
    logger.error('Webhook signature verification failed:', error.message);
    return res.status(400).json({ error: 'Invalid signature' });
  }

  try {
    // Process the event
    await paymentService.handleWebhook(event);
    
    // Log successful processing
    logger.info(`Webhook ${event.type} processed successfully`, {
      eventId: event.id,
      type: event.type,
    });

    res.json({ received: true });
  } catch (error: any) {
    logger.error('Webhook processing error:', error);
    
    // Return success to avoid retries for non-critical errors
    res.json({ 
      received: true, 
      warning: 'Event received but processing failed',
    });
  }
});

/**
 * POST /webhooks/paypal
 * Handle PayPal webhook events
 */
router.post('/paypal', async (req: Request, res: Response) => {
  try {
    // Verify PayPal webhook signature
    // TODO: Implement PayPal webhook verification
    
    const event = req.body;
    
    logger.info(`PayPal webhook received: ${event.event_type}`, {
      eventId: event.id,
      type: event.event_type,
    });

    // Process based on event type
    switch (event.event_type) {
      case 'PAYMENT.CAPTURE.COMPLETED':
        // Handle successful payment
        break;
      
      case 'PAYMENT.CAPTURE.REFUNDED':
        // Handle refund
        break;
      
      default:
        logger.info(`Unhandled PayPal event type: ${event.event_type}`);
    }

    res.json({ received: true });
  } catch (error: any) {
    logger.error('PayPal webhook processing error:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

/**
 * GET /webhooks/test
 * Test webhook endpoint (development only)
 */
if (process.env.NODE_ENV === 'development') {
  router.get('/test', async (req: Request, res: Response) => {
    res.json({
      message: 'Webhook endpoint is working',
      endpoints: {
        stripe: '/webhooks/stripe',
        paypal: '/webhooks/paypal',
      },
      configured: {
        stripe: !!process.env.STRIPE_WEBHOOK_SECRET,
        paypal: !!process.env.PAYPAL_WEBHOOK_ID,
      },
    });
  });
}

export { router as webhooksRouter };