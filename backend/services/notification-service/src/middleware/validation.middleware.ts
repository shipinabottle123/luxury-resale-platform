import { Request, Response, NextFunction } from 'express';
import Joi from 'joi';
import { NotificationType, NotificationChannel, Priority } from '@prisma/client';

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

// Notification validation schemas
export const sendNotificationSchema = Joi.object({
  userId: Joi.string().optional(),
  type: Joi.string().valid(...Object.values(NotificationType)).required(),
  channel: Joi.alternatives().try(
    Joi.string().valid(...Object.values(NotificationChannel)),
    Joi.array().items(Joi.string().valid(...Object.values(NotificationChannel)))
  ).optional(),
  subject: Joi.string().max(200).optional(),
  content: Joi.string().optional(),
  templateId: Joi.string().optional(),
  templateData: Joi.object().optional(),
  priority: Joi.string().valid(...Object.values(Priority)).optional(),
  scheduledFor: Joi.date().optional(),
  metadata: Joi.object().optional(),
});

export const bulkNotificationSchema = Joi.object({
  userIds: Joi.array().items(Joi.string()).required(),
  type: Joi.string().valid(...Object.values(NotificationType)).required(),
  channel: Joi.alternatives().try(
    Joi.string().valid(...Object.values(NotificationChannel)),
    Joi.array().items(Joi.string().valid(...Object.values(NotificationChannel)))
  ).optional(),
  subject: Joi.string().max(200).optional(),
  content: Joi.string().optional(),
  templateId: Joi.string().optional(),
  templateData: Joi.object().optional(),
  priority: Joi.string().valid(...Object.values(Priority)).optional(),
  scheduledFor: Joi.date().optional(),
});

export const updatePreferencesSchema = Joi.object({
  emailEnabled: Joi.boolean().optional(),
  smsEnabled: Joi.boolean().optional(),
  pushEnabled: Joi.boolean().optional(),
  marketingEmails: Joi.boolean().optional(),
  priceAlerts: Joi.boolean().optional(),
  orderUpdates: Joi.boolean().optional(),
  newListings: Joi.boolean().optional(),
  recommendations: Joi.boolean().optional(),
  quietHoursStart: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
  quietHoursEnd: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/).optional(),
  timezone: Joi.string().optional(),
  maxDailyEmails: Joi.number().min(0).max(100).optional(),
  maxDailySms: Joi.number().min(0).max(50).optional(),
  maxDailyPush: Joi.number().min(0).max(200).optional(),
});