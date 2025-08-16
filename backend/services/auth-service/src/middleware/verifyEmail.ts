import { Request, Response, NextFunction } from 'express';
import { prisma } from '../index';
import { logger } from '../utils/logger';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email?: string;
    isVerified?: boolean;
  };
}

export const requireEmailVerification = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { isVerified: true, email: true },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (!user.isVerified) {
      logger.warn(`Unverified user attempted to access protected route: ${user.email}`);
      return res.status(403).json({
        error: 'Email verification required',
        message: 'Please verify your email address to access this feature',
      });
    }

    // Add verification status to request
    req.user.isVerified = user.isVerified;
    next();
  } catch (error) {
    logger.error('Email verification check failed:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Optional verification - doesn't block but adds status to request
export const checkEmailVerification = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (req.user?.id) {
      const user = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { isVerified: true },
      });

      if (user) {
        req.user.isVerified = user.isVerified;
      }
    }
    next();
  } catch (error) {
    // Don't block on error, just log
    logger.error('Email verification status check failed:', error);
    next();
  }
};