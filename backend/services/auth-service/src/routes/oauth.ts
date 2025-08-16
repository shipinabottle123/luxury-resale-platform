import { Router, Request, Response } from 'express';
import passport from 'passport';
import { generateTokens } from '../utils/tokens';
import { logger } from '../utils/logger';
import { config } from '../config';

const router = Router();

interface AuthUser {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  role: string;
}

// Google OAuth routes
router.get(
  '/google',
  passport.authenticate('google', {
    scope: ['profile', 'email'],
    prompt: 'select_account', // Always show account selection
  })
);

router.get(
  '/google/callback',
  passport.authenticate('google', { 
    failureRedirect: `${config.frontend.url}/auth/error?provider=google`,
    session: false, // We'll handle JWT ourselves
  }),
  async (req: Request, res: Response) => {
    try {
      const user = req.user as AuthUser;
      
      if (!user) {
        return res.redirect(`${config.frontend.url}/auth/error?message=no_user`);
      }

      // Generate JWT tokens
      const { accessToken, refreshToken } = await generateTokens({
        userId: user.id,
        email: user.email,
        role: user.role,
      });

      // Store refresh token in database
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();
      
      await prisma.refreshToken.create({
        data: {
          userId: user.id,
          token: refreshToken,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
        },
      });

      logger.info('OAuth login successful', { 
        userId: user.id,
        provider: 'google' 
      });

      // Redirect to frontend with tokens in URL params (temporary)
      // In production, use secure cookie or post message
      const redirectUrl = new URL(`${config.frontend.url}/auth/success`);
      redirectUrl.searchParams.set('token', accessToken);
      redirectUrl.searchParams.set('refreshToken', refreshToken);
      
      res.redirect(redirectUrl.toString());
    } catch (error) {
      logger.error('OAuth callback error', error);
      res.redirect(`${config.frontend.url}/auth/error?message=token_generation_failed`);
    }
  }
);

// Link existing account with Google
router.post(
  '/link/google',
  passport.authenticate('jwt', { session: false }),
  async (req: Request, res: Response) => {
    try {
      const user = req.user as AuthUser;
      
      // Store user ID in session for linking after OAuth
      (req.session as any).linkAccountUserId = user.id;
      
      // Redirect to Google OAuth
      res.json({
        success: true,
        authUrl: `/auth/oauth/google?link=true`,
      });
    } catch (error) {
      logger.error('Account linking error', error);
      res.status(500).json({
        success: false,
        error: 'Failed to initiate account linking',
      });
    }
  }
);

// Unlink Google account
router.delete(
  '/unlink/google',
  passport.authenticate('jwt', { session: false }),
  async (req: Request, res: Response) => {
    try {
      const user = req.user as AuthUser;
      
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();
      
      // Check if user has a password set
      const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        include: { profile: true },
      });
      
      if (!dbUser?.passwordHash) {
        return res.status(400).json({
          success: false,
          error: 'Cannot unlink Google account without a password set',
        });
      }
      
      const profileData = dbUser.profile?.preferences as any || {};
      delete profileData.googleId;
      delete profileData.authProvider;
      
      await prisma.profile.update({
        where: { userId: user.id },
        data: {
          preferences: profileData,
        },
      });
      
      logger.info('Google account unlinked', { userId: user.id });
      
      res.json({
        success: true,
        message: 'Google account unlinked successfully',
      });
    } catch (error) {
      logger.error('Account unlinking error', error);
      res.status(500).json({
        success: false,
        error: 'Failed to unlink account',
      });
    }
  }
);

// Check OAuth link status
router.get(
  '/status',
  passport.authenticate('jwt', { session: false }),
  async (req: Request, res: Response) => {
    try {
      const user = req.user as AuthUser;
      
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();
      
      const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        include: { profile: true },
      });
      
      const profileData = dbUser?.profile?.preferences as any || {};
      
      res.json({
        google: {
          linked: !!profileData.googleId,
          email: dbUser?.email,
        },
        hasPassword: !!dbUser?.passwordHash,
      });
    } catch (error) {
      logger.error('OAuth status check error', error);
      res.status(500).json({
        success: false,
        error: 'Failed to check OAuth status',
      });
    }
  }
);

export default router;