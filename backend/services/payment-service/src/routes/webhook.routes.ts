import { Router, Request, Response } from 'express';
import { StripeProvider } from '../providers/stripe.provider';
import { PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger';
import { config } from '../config';

const router = Router();
const prisma = new PrismaClient();
const stripeProvider = new StripeProvider();

// Stripe webhook endpoint
router.post('/webhooks/stripe', async (req: Request, res: Response) => {
  try {
    const signature = req.headers['stripe-signature'] as string;
    
    if (!signature) {
      res.status(400).json({ error: 'Missing signature' });
      return;
    }

    // Verify webhook signature
    const rawBody = JSON.stringify(req.body);
    if (!stripeProvider.verifyWebhookSignature(rawBody, signature)) {
      res.status(401).json({ error: 'Invalid signature' });
      return;
    }

    const event = req.body;

    // Check if we've already processed this event
    const existingEvent = await prisma.webhookEvent.findUnique({
      where: { eventId: event.id },
    });

    if (existingEvent) {
      logger.info('Webhook event already processed', { eventId: event.id });
      res.json({ received: true });
      return;
    }

    // Store webhook event
    await prisma.webhookEvent.create({
      data: {
        provider: 'STRIPE',
        eventType: event.type,
        eventId: event.id,
        payload: event,
      },
    });

    // Process the event
    await stripeProvider.handleWebhookEvent(event);

    // Mark as processed
    await prisma.webhookEvent.update({
      where: { eventId: event.id },
      data: {
        processed: true,
        processedAt: new Date(),
      },
    });

    res.json({ received: true });
  } catch (error) {
    logger.error('Stripe webhook error', error);
    
    // Store error for debugging
    if (req.body?.id) {
      await prisma.webhookEvent.upsert({
        where: { eventId: req.body.id },
        create: {
          provider: 'STRIPE',
          eventType: req.body.type || 'unknown',
          eventId: req.body.id,
          payload: req.body,
          processed: false,
          processingError: error instanceof Error ? error.message : 'Unknown error',
        },
        update: {
          processingError: error instanceof Error ? error.message : 'Unknown error',
        },
      });
    }

    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// PayPal webhook endpoint
router.post('/webhooks/paypal', async (req: Request, res: Response) => {
  try {
    // PayPal webhook implementation would go here
    logger.info('PayPal webhook received', { body: req.body });
    
    res.json({ received: true });
  } catch (error) {
    logger.error('PayPal webhook error', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// Health check for webhook endpoints
router.get('/webhooks/health', (req: Request, res: Response) => {
  res.json({ 
    status: 'healthy',
    webhooks: {
      stripe: config.stripe.webhookSecret ? 'configured' : 'not configured',
      paypal: 'not implemented',
    },
  });
});

export default router;