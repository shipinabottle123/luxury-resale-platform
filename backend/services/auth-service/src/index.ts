import express, { Application } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import session from 'express-session';
import passport from 'passport';
import { PrismaClient } from '@prisma/client';
import { authRouter } from './routes/auth';
import { userRouter } from './routes/user';
import oauthRouter from './routes/oauth';
import mfaRouter from './routes/mfa';
import { healthRouter } from './routes/health';
import { errorHandler } from './middleware/errorHandler';
import { logger } from './utils/logger';
import { config } from './config';
import { configureGoogleStrategy } from './strategies/google.strategy';
import { configureJwtStrategy } from './strategies/jwt.strategy';

const app: Application = express();
const PORT = config.PORT || 3001;

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
});

// Middleware
app.use(helmet());
app.use(cors({
  origin: config.frontend.url,
  credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session middleware for OAuth
app.use(session({
  secret: config.session.secret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: config.NODE_ENV === 'production',
    httpOnly: true,
    maxAge: config.session.maxAge,
  },
}));

// Initialize Passport
app.use(passport.initialize());
app.use(passport.session());

// Configure authentication strategies
configureGoogleStrategy();
configureJwtStrategy();

// Routes
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/users', userRouter);
app.use('/auth/oauth', oauthRouter);
app.use('/api/v1/auth/mfa', mfaRouter);

// Health check with database verification
app.use('/health', healthRouter);

// Error handling
app.use(errorHandler);

// Graceful shutdown
const gracefulShutdown = async () => {
  logger.info('Starting graceful shutdown...');
  await prisma.$disconnect();
  process.exit(0);
};

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

// Start server
app.listen(PORT, () => {
  logger.info(`Auth Service running on port ${PORT}`);
});