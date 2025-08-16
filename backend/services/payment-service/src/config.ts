import dotenv from 'dotenv';
import Joi from 'joi';

dotenv.config();

const envSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  PORT: Joi.number().default(3003),
  DATABASE_URL: Joi.string().required(),
  REDIS_URL: Joi.string().default('redis://localhost:6379'),
  
  // Stripe Configuration
  STRIPE_SECRET_KEY: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.required(),
    otherwise: Joi.optional()
  }),
  STRIPE_WEBHOOK_SECRET: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.required(),
    otherwise: Joi.optional()
  }),
  
  // PayPal Configuration
  PAYPAL_CLIENT_ID: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.required(),
    otherwise: Joi.optional()
  }),
  PAYPAL_CLIENT_SECRET: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.required(),
    otherwise: Joi.optional()
  }),
  PAYPAL_MODE: Joi.string().valid('sandbox', 'production').default('sandbox'),
  
  // Security
  ENCRYPTION_KEY: Joi.string().min(32).required(),
  
  // Service URLs
  AUTH_SERVICE_URL: Joi.string().default('http://localhost:3001'),
  NOTIFICATION_SERVICE_URL: Joi.string().default('http://localhost:3004'),
  
  // Rate Limiting
  MAX_PAYMENT_ATTEMPTS: Joi.number().default(3),
  PAYMENT_ATTEMPT_WINDOW: Joi.number().default(3600), // 1 hour in seconds
  
  // Fees (as decimal percentages)
  PLATFORM_FEE_PERCENTAGE: Joi.number().default(0.05), // 5%
  STRIPE_FEE_PERCENTAGE: Joi.number().default(0.029), // 2.9%
  STRIPE_FEE_FIXED: Joi.number().default(0.30), // $0.30
  PAYPAL_FEE_PERCENTAGE: Joi.number().default(0.0349), // 3.49%
  PAYPAL_FEE_FIXED: Joi.number().default(0.49), // $0.49
}).unknown();

const { error, value: envVars } = envSchema.validate(process.env);

if (error) {
  throw new Error(`Config validation error: ${error.message}`);
}

export const config = {
  env: envVars.NODE_ENV,
  port: envVars.PORT,
  database: {
    url: envVars.DATABASE_URL,
  },
  redis: {
    url: envVars.REDIS_URL,
  },
  stripe: {
    secretKey: envVars.STRIPE_SECRET_KEY,
    webhookSecret: envVars.STRIPE_WEBHOOK_SECRET,
  },
  paypal: {
    clientId: envVars.PAYPAL_CLIENT_ID,
    clientSecret: envVars.PAYPAL_CLIENT_SECRET,
    mode: envVars.PAYPAL_MODE,
  },
  security: {
    encryptionKey: envVars.ENCRYPTION_KEY,
  },
  services: {
    auth: envVars.AUTH_SERVICE_URL,
    notification: envVars.NOTIFICATION_SERVICE_URL,
  },
  rateLimiting: {
    maxPaymentAttempts: envVars.MAX_PAYMENT_ATTEMPTS,
    attemptWindow: envVars.PAYMENT_ATTEMPT_WINDOW,
  },
  fees: {
    platform: envVars.PLATFORM_FEE_PERCENTAGE,
    stripe: {
      percentage: envVars.STRIPE_FEE_PERCENTAGE,
      fixed: envVars.STRIPE_FEE_FIXED,
    },
    paypal: {
      percentage: envVars.PAYPAL_FEE_PERCENTAGE,
      fixed: envVars.PAYPAL_FEE_FIXED,
    },
  },
  isDevelopment: envVars.NODE_ENV === 'development',
  isProduction: envVars.NODE_ENV === 'production',
  isTest: envVars.NODE_ENV === 'test',
};