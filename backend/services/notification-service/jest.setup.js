// Notification Service specific Jest setup
import { PrismaClient } from '@prisma/client';

// Mock Prisma Client
jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => ({
    notification: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    notificationTemplate: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    notificationEvent: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
    userPreference: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
    },
    unsubscribeToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    $disconnect: jest.fn(),
  })),
  NotificationType: {
    WELCOME: 'WELCOME',
    EMAIL_VERIFICATION: 'EMAIL_VERIFICATION',
    PASSWORD_RESET: 'PASSWORD_RESET',
    PAYMENT_SUCCESS: 'PAYMENT_SUCCESS',
    PAYMENT_FAILED: 'PAYMENT_FAILED',
    PRICE_DROP: 'PRICE_DROP',
    NEW_LISTING_MATCH: 'NEW_LISTING_MATCH',
  },
  NotificationChannel: {
    EMAIL: 'EMAIL',
    SMS: 'SMS',
    PUSH: 'PUSH',
    IN_APP: 'IN_APP',
  },
  NotificationStatus: {
    PENDING: 'PENDING',
    QUEUED: 'QUEUED',
    SENDING: 'SENDING',
    SENT: 'SENT',
    DELIVERED: 'DELIVERED',
    READ: 'READ',
    FAILED: 'FAILED',
    BOUNCED: 'BOUNCED',
    UNSUBSCRIBED: 'UNSUBSCRIBED',
  },
  Priority: {
    LOW: 'LOW',
    MEDIUM: 'MEDIUM',
    HIGH: 'HIGH',
    URGENT: 'URGENT',
  },
}));

// Mock email providers
jest.mock('@sendgrid/mail', () => ({
  setApiKey: jest.fn(),
  send: jest.fn(),
}));

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({
    sendMail: jest.fn(),
    verify: jest.fn(),
  })),
}));

// Mock SMS provider
jest.mock('twilio', () => {
  return jest.fn(() => ({
    messages: {
      create: jest.fn(),
      list: jest.fn(),
    },
    lookups: {
      v2: {
        phoneNumbers: jest.fn(() => ({
          fetch: jest.fn(),
        })),
      },
    },
    api: {
      accounts: jest.fn(() => ({
        fetch: jest.fn(),
      })),
    },
  }));
});

// Mock BullMQ
jest.mock('bullmq', () => ({
  Queue: jest.fn(() => ({
    add: jest.fn(),
    addBulk: jest.fn(),
    getJob: jest.fn(),
    getJobs: jest.fn(),
    getWaitingCount: jest.fn(() => Promise.resolve(0)),
    getActiveCount: jest.fn(() => Promise.resolve(0)),
    getCompletedCount: jest.fn(() => Promise.resolve(0)),
    getFailedCount: jest.fn(() => Promise.resolve(0)),
    getDelayedCount: jest.fn(() => Promise.resolve(0)),
    getPausedCount: jest.fn(() => Promise.resolve(0)),
    pause: jest.fn(),
    resume: jest.fn(),
    clean: jest.fn(),
    close: jest.fn(),
  })),
  Worker: jest.fn(() => ({
    on: jest.fn(),
    close: jest.fn(),
  })),
  QueueEvents: jest.fn(() => ({
    on: jest.fn(),
    close: jest.fn(),
  })),
}));

// Mock Redis
jest.mock('ioredis', () => {
  return jest.fn(() => ({
    get: jest.fn(),
    set: jest.fn(),
    setex: jest.fn(),
    del: jest.fn(),
    exists: jest.fn(),
    expire: jest.fn(),
    ttl: jest.fn(),
    quit: jest.fn(),
    on: jest.fn(),
  }));
});

// Mock Firebase Admin
jest.mock('firebase-admin', () => ({
  initializeApp: jest.fn(),
  messaging: jest.fn(() => ({
    send: jest.fn(),
    sendMulticast: jest.fn(),
  })),
  credential: {
    cert: jest.fn(),
  },
}));

// Mock web-push
jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn(),
}));

// Mock Handlebars
jest.mock('handlebars', () => ({
  compile: jest.fn((template) => (data) => template),
  registerHelper: jest.fn(),
}));

// Mock MJML
jest.mock('mjml', () => {
  return jest.fn((mjml) => ({
    html: '<html>Mock HTML</html>',
    errors: [],
  }));
});

beforeEach(() => {
  jest.clearAllMocks();
});