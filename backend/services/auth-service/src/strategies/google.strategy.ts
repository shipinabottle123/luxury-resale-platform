import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { PrismaClient } from '@prisma/client';
import { config } from '../config';
import { logger } from '../utils/logger';

const prisma = new PrismaClient();

export const configureGoogleStrategy = () => {
  passport.use(
    new GoogleStrategy(
      {
        clientID: config.oauth.google.clientId,
        clientSecret: config.oauth.google.clientSecret,
        callbackURL: config.oauth.google.callbackUrl,
        scope: ['profile', 'email'],
      },
      async (accessToken, refreshToken, profile, done) => {
        try {
          logger.info('Google OAuth callback', { 
            googleId: profile.id,
            email: profile.emails?.[0]?.value 
          });

          const email = profile.emails?.[0]?.value;
          
          if (!email) {
            return done(new Error('No email found in Google profile'), false);
          }

          // Check if user exists with this email
          let user = await prisma.user.findUnique({
            where: { email },
            include: { profile: true },
          });

          if (!user) {
            // Create new user from Google profile
            user = await prisma.user.create({
              data: {
                email,
                // Google users don't have a password
                passwordHash: '',
                firstName: profile.name?.givenName || '',
                lastName: profile.name?.familyName || '',
                isVerified: true, // Google accounts are pre-verified
                profile: {
                  create: {
                    avatarUrl: profile.photos?.[0]?.value,
                    preferences: {
                      authProvider: 'google',
                      googleId: profile.id,
                    },
                  },
                },
              },
              include: { profile: true },
            });

            logger.info('New user created via Google OAuth', { userId: user.id });
          } else {
            // Update existing user's Google info
            const profileData = user.profile?.preferences as any || {};
            
            // Link Google account if not already linked
            if (!profileData.googleId) {
              await prisma.profile.update({
                where: { userId: user.id },
                data: {
                  preferences: {
                    ...profileData,
                    authProvider: 'google',
                    googleId: profile.id,
                  },
                  avatarUrl: user.profile?.avatarUrl || profile.photos?.[0]?.value,
                },
              });

              logger.info('Google account linked to existing user', { userId: user.id });
            }

            // Mark as verified if not already
            if (!user.isVerified) {
              await prisma.user.update({
                where: { id: user.id },
                data: { isVerified: true },
              });
            }
          }

          return done(null, {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            role: user.role,
          });
        } catch (error) {
          logger.error('Google OAuth error', error);
          return done(error as Error, false);
        }
      }
    )
  );

  // Serialize user for session
  passport.serializeUser((user: any, done) => {
    done(null, user.id);
  });

  // Deserialize user from session
  passport.deserializeUser(async (id: string, done) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
        },
      });
      
      done(null, user);
    } catch (error) {
      done(error, null);
    }
  });
};