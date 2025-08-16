import { Request, Response, NextFunction } from 'express';
import Joi from 'joi';
import { PaymentProvider, TransactionType } from '@prisma/client';

export const validateRequest = (schema: Joi.ObjectSchema) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const { error } = schema.validate(req.body);
    
    if (error) {
      res.status(400).json({
        error: 'Validation error',
        details: error.details.map(d => d.message),
      });
      return;
    }
    
    next();
  };
};

// Payment validation schemas
export const createPaymentSchema = Joi.object({
  amount: Joi.number().positive().required(),
  currency: Joi.string().length(3).uppercase().default('USD'),
  provider: Joi.string().valid(...Object.values(PaymentProvider)).required(),
  type: Joi.string().valid(...Object.values(TransactionType)).required(),
  paymentMethodId: Joi.string().optional(),
  metadata: Joi.object().optional(),
  idempotencyKey: Joi.string().optional(),
});

export const processPaymentSchema = Joi.object({
  providerPaymentMethodId: Joi.string().required(),
  savePaymentMethod: Joi.boolean().optional(),
});

export const refundPaymentSchema = Joi.object({
  amount: Joi.number().positive().optional(),
  reason: Joi.string().max(500).optional(),
});

export const webhookSchema = Joi.object({
  provider: Joi.string().valid(...Object.values(PaymentProvider)).required(),
  eventType: Joi.string().required(),
  eventId: Joi.string().required(),
  data: Joi.object().required(),
  signature: Joi.string().optional(),
});