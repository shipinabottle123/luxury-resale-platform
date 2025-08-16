import dotenv from 'dotenv';
import Joi from 'joi';

dotenv.config();

const envSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  PORT: Joi.number().default(3004),
  DATABASE_URL: Joi.string().required(),
  REDIS_URL: Joi.string().default('redis://localhost:6379'),
  
  // Email Configuration
  EMAIL_PROVIDER: Joi.string().valid('sendgrid', 'smtp', 'ses').default('smtp'),
  SENDGRID_API_KEY: Joi.string().when('EMAIL_PROVIDER', {
    is: 'sendgrid',
    then: Joi.required(),
    otherwise: Joi.optional()
  }),
  SMTP_HOST: Joi.string().when('EMAIL_PROVIDER', {
    is: 'smtp',
    then: Joi.required(),
    otherwise: Joi.optional()
  }),
  SMTP_PORT: Joi.number().when('EMAIL_PROVIDER', {
    is: 'smtp',
    then: Joi.required(),
    otherwise: Joi.optional()
  }),
  SMTP_USER: Joi.string().when('EMAIL_PROVIDER', {
    is: 'smtp',
    then: Joi.required(),
    otherwise: Joi.optional()
  }),
  SMTP_PASS: Joi.string().when('EMAIL_PROVIDER', {
    is: 'smtp',
    then: Joi.required(),
    otherwise: Joi.optional()
  }),
  EMAIL_FROM: Joi.string().email().default('noreply@luxuryresale.com'),
  EMAIL_REPLY_TO: Joi.string().email().default('support@luxuryresale.com'),
  
  // SMS Configuration
  SMS_PROVIDER: Joi.string().valid('twilio', 'sns').default('twilio'),
  TWILIO_ACCOUNT_SID: Joi.string().when('SMS_PROVIDER', {
    is: 'twilio',
    then: Joi.required(),
    otherwise: Joi.optional()
  }),
  TWILIO_AUTH_TOKEN: Joi.string().when('SMS_PROVIDER', {
    is: 'twilio',
    then: Joi.required(),
    otherwise: Joi.optional()
  }),
  TWILIO_FROM_NUMBER: Joi.string().when('SMS_PROVIDER', {
    is: 'twilio',
    then: Joi.required(),
    otherwise: Joi.optional()
  }),
  
  // Push Notification Configuration
  FIREBASE_PROJECT_ID: Joi.string().optional(),
  FIREBASE_PRIVATE_KEY: Joi.string().optional(),
  FIREBASE_CLIENT_EMAIL: Joi.string().optional(),
  VAPID_PUBLIC_KEY: Joi.string().optional(),
  VAPID_PRIVATE_KEY: Joi.string().optional(),
  
  // Queue Configuration
  QUEUE_CONCURRENCY: Joi.number().default(5),
  QUEUE_MAX_RETRIES: Joi.number().default(3),
  QUEUE_RETRY_DELAY: Joi.number().default(60000), // 1 minute
  
  // Rate Limiting
  MAX_EMAILS_PER_MINUTE: Joi.number().default(30),
  MAX_SMS_PER_MINUTE: Joi.number().default(10),
  MAX_PUSH_PER_MINUTE: Joi.number().default(100),
  
  // Service URLs
  AUTH_SERVICE_URL: Joi.string().default('http://localhost:3001'),
  FRONTEND_URL: Joi.string().default('http://localhost:3000'),
  
  // Security
  UNSUBSCRIBE_TOKEN_SECRET: Joi.string().min(32).required(),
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
  email: {
    provider: envVars.EMAIL_PROVIDER,
    from: envVars.EMAIL_FROM,
    replyTo: envVars.EMAIL_REPLY_TO,
    sendgrid: {
      apiKey: envVars.SENDGRID_API_KEY,
    },
    smtp: {
      host: envVars.SMTP_HOST,
      port: envVars.SMTP_PORT,
      user: envVars.SMTP_USER,
      pass: envVars.SMTP_PASS,
    },
  },
  sms: {
    provider: envVars.SMS_PROVIDER,
    twilio: {
      accountSid: envVars.TWILIO_ACCOUNT_SID,
      authToken: envVars.TWILIO_AUTH_TOKEN,
      fromNumber: envVars.TWILIO_FROM_NUMBER,
    },
  },
  push: {
    firebase: {
      projectId: envVars.FIREBASE_PROJECT_ID,
      privateKey: envVars.FIREBASE_PRIVATE_KEY,
      clientEmail: envVars.FIREBASE_CLIENT_EMAIL,
    },
    vapid: {
      publicKey: envVars.VAPID_PUBLIC_KEY,
      privateKey: envVars.VAPID_PRIVATE_KEY,
    },
  },
  queue: {
    concurrency: envVars.QUEUE_CONCURRENCY,
    maxRetries: envVars.QUEUE_MAX_RETRIES,
    retryDelay: envVars.QUEUE_RETRY_DELAY,
  },
  rateLimits: {
    emailPerMinute: envVars.MAX_EMAILS_PER_MINUTE,
    smsPerMinute: envVars.MAX_SMS_PER_MINUTE,
    pushPerMinute: envVars.MAX_PUSH_PER_MINUTE,
  },
  services: {
    auth: envVars.AUTH_SERVICE_URL,
    frontend: envVars.FRONTEND_URL,
  },
  security: {
    unsubscribeTokenSecret: envVars.UNSUBSCRIBE_TOKEN_SECRET,
  },
  isDevelopment: envVars.NODE_ENV === 'development',
  isProduction: envVars.NODE_ENV === 'production',
  isTest: envVars.NODE_ENV === 'test',
};