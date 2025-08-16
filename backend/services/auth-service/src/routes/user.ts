import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../index';
import { validateProfileUpdate } from '../validators/auth';
import { logger } from '../utils/logger';
import { AppError } from '../middleware/errorHandler';

export const userRouter = Router();

// Middleware to extract user from headers (set by API Gateway)
const extractUser = (req: Request, res: Response, next: NextFunction) => {
  const userId = req.headers['x-user-id'] as string;
  const userEmail = req.headers['x-user-email'] as string;
  
  if (!userId) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  
  (req as any).userId = userId;
  (req as any).userEmail = userEmail;
  next();
};

// Get user profile
userRouter.get('/profile', extractUser, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).userId;
    
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        isVerified: true,
        createdAt: true,
        profile: {
          select: {
            phoneNumber: true,
            avatarUrl: true,
            preferences: true,
            notificationSettings: true,
          },
        },
        _count: {
          select: {
            favorites: true,
            alerts: true,
          },
        },
      },
    });
    
    if (!user) {
      throw new AppError('User not found', 404);
    }
    
    res.json({
      user: {
        ...user,
        favoritesCount: user._count.favorites,
        alertsCount: user._count.alerts,
      },
    });
  } catch (error) {
    next(error);
  }
});

// Update user profile
userRouter.put('/profile', extractUser, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).userId;
    const { error, value } = validateProfileUpdate(req.body);
    
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }
    
    const { firstName, lastName, phoneNumber, preferences, notificationSettings } = value;
    
    // Update user and profile in transaction
    const updatedUser = await prisma.$transaction(async (tx) => {
      // Update user basic info
      if (firstName || lastName) {
        await tx.user.update({
          where: { id: userId },
          data: {
            ...(firstName && { firstName }),
            ...(lastName && { lastName }),
          },
        });
      }
      
      // Update profile
      const profile = await tx.profile.upsert({
        where: { userId },
        create: {
          userId,
          phoneNumber,
          preferences: preferences || {},
          notificationSettings: notificationSettings || {},
        },
        update: {
          ...(phoneNumber && { phoneNumber }),
          ...(preferences && { preferences }),
          ...(notificationSettings && { notificationSettings }),
        },
      });
      
      return tx.user.findUnique({
        where: { id: userId },
        include: { profile: true },
      });
    });
    
    logger.info(`Profile updated for user: ${userId}`);
    
    res.json({
      message: 'Profile updated successfully',
      user: updatedUser,
    });
  } catch (error) {
    next(error);
  }
});

// Get user favorites
userRouter.get('/favorites', extractUser, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).userId;
    const { page = 1, limit = 20 } = req.query;
    
    const skip = (Number(page) - 1) * Number(limit);
    
    const [favorites, total] = await Promise.all([
      prisma.favorite.findMany({
        where: { userId },
        skip,
        take: Number(limit),
        orderBy: { createdAt: 'desc' },
      }),
      prisma.favorite.count({
        where: { userId },
      }),
    ]);
    
    res.json({
      favorites,
      total,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(total / Number(limit)),
    });
  } catch (error) {
    next(error);
  }
});

// Add favorite
userRouter.post('/favorites', extractUser, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).userId;
    const { listingId, platform } = req.body;
    
    if (!listingId || !platform) {
      return res.status(400).json({ error: 'Listing ID and platform are required' });
    }
    
    const favorite = await prisma.favorite.create({
      data: {
        userId,
        listingId,
        platform,
      },
    });
    
    logger.info(`Favorite added for user ${userId}: ${listingId}`);
    
    res.status(201).json({
      message: 'Favorite added successfully',
      favorite,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return res.status(409).json({ error: 'Item already in favorites' });
    }
    next(error);
  }
});

// Remove favorite
userRouter.delete('/favorites/:id', extractUser, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).userId;
    const { id } = req.params;
    
    await prisma.favorite.deleteMany({
      where: {
        id,
        userId, // Ensure user owns the favorite
      },
    });
    
    res.json({ message: 'Favorite removed successfully' });
  } catch (error) {
    next(error);
  }
});

// Get user alerts
userRouter.get('/alerts', extractUser, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).userId;
    
    const alerts = await prisma.alert.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    
    res.json({ alerts });
  } catch (error) {
    next(error);
  }
});

// Create alert
userRouter.post('/alerts', extractUser, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).userId;
    const { name, criteria } = req.body;
    
    if (!name || !criteria) {
      return res.status(400).json({ error: 'Alert name and criteria are required' });
    }
    
    const alert = await prisma.alert.create({
      data: {
        userId,
        name,
        criteria,
        isActive: true,
      },
    });
    
    logger.info(`Alert created for user ${userId}: ${name}`);
    
    res.status(201).json({
      message: 'Alert created successfully',
      alert,
    });
  } catch (error) {
    next(error);
  }
});

// Update alert
userRouter.put('/alerts/:id', extractUser, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).userId;
    const { id } = req.params;
    const { name, criteria, isActive } = req.body;
    
    const alert = await prisma.alert.updateMany({
      where: {
        id,
        userId, // Ensure user owns the alert
      },
      data: {
        ...(name && { name }),
        ...(criteria && { criteria }),
        ...(isActive !== undefined && { isActive }),
      },
    });
    
    if (alert.count === 0) {
      throw new AppError('Alert not found', 404);
    }
    
    res.json({ message: 'Alert updated successfully' });
  } catch (error) {
    next(error);
  }
});

// Delete alert
userRouter.delete('/alerts/:id', extractUser, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).userId;
    const { id } = req.params;
    
    await prisma.alert.deleteMany({
      where: {
        id,
        userId, // Ensure user owns the alert
      },
    });
    
    res.json({ message: 'Alert deleted successfully' });
  } catch (error) {
    next(error);
  }
});

// Import for Prisma types
import { Prisma } from '@prisma/client';