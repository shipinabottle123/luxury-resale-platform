import request from 'supertest';
import express from 'express';
import passport from 'passport';
import oauthRouter from '../oauth';
import { generateTokens } from '../../utils/tokens';
import { logger } from '../../utils/logger';

// Mock dependencies
jest.mock('../../utils/tokens');
jest.mock('../../utils/logger');
jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn().mockImplementation(() => ({
    user: {
      findUnique: jest.fn(),
    },
    profile: {
      update: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(),
    },
  })),
}));

const app = express();
app.use(express.json());
app.use(oauthRouter);

describe('OAuth Routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /google', () => {
    it('should initiate Google OAuth flow', async () => {
      const authenticateSpy = jest.spyOn(passport, 'authenticate').mockImplementation(
        () => (req: any, res: any, next: any) => next()
      );

      const response = await request(app).get('/google');

      expect(authenticateSpy).toHaveBeenCalledWith('google', {
        scope: ['profile', 'email'],
        prompt: 'select_account',
      });
    });
  });

  describe('GET /google/callback', () => {
    it('should handle successful OAuth callback', async () => {
      const mockUser = {
        id: 'user-123',
        email: 'test@example.com',
        role: 'USER',
      };

      const mockTokens = {
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
      };

      // Mock passport authentication
      jest.spyOn(passport, 'authenticate').mockImplementation(
        () => (req: any, res: any, next: any) => {
          req.user = mockUser;
          next();
        }
      );

      (generateTokens as jest.Mock).mockResolvedValue(mockTokens);

      const response = await request(app).get('/google/callback');

      // Should redirect to frontend with tokens
      expect(response.status).toBe(302);
      expect(response.header.location).toContain('/auth/success');
      expect(response.header.location).toContain('token=mock-access-token');
      expect(response.header.location).toContain('refreshToken=mock-refresh-token');
    });

    it('should handle OAuth callback error', async () => {
      // Mock passport authentication failure
      jest.spyOn(passport, 'authenticate').mockImplementation(
        () => (req: any, res: any, next: any) => {
          req.user = null;
          next();
        }
      );

      const response = await request(app).get('/google/callback');

      expect(response.status).toBe(302);
      expect(response.header.location).toContain('/auth/error');
      expect(response.header.location).toContain('message=no_user');
    });
  });

  describe('POST /link/google', () => {
    it('should initiate account linking', async () => {
      const mockUser = {
        id: 'user-123',
        email: 'test@example.com',
        role: 'USER',
      };

      // Mock JWT authentication
      jest.spyOn(passport, 'authenticate').mockImplementation(
        () => (req: any, res: any, next: any) => {
          req.user = mockUser;
          req.session = {};
          next();
        }
      );

      const response = await request(app)
        .post('/link/google')
        .set('Authorization', 'Bearer mock-token');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        authUrl: '/auth/oauth/google?link=true',
      });
    });
  });

  describe('DELETE /unlink/google', () => {
    it('should prevent unlinking without password', async () => {
      const mockUser = {
        id: 'user-123',
        email: 'test@example.com',
        role: 'USER',
      };

      const { PrismaClient } = require('@prisma/client');
      const mockPrisma = new PrismaClient();
      
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-123',
        passwordHash: null, // No password set
        profile: {
          preferences: { googleId: 'google-123' },
        },
      });

      jest.spyOn(passport, 'authenticate').mockImplementation(
        () => (req: any, res: any, next: any) => {
          req.user = mockUser;
          next();
        }
      );

      const response = await request(app)
        .delete('/unlink/google')
        .set('Authorization', 'Bearer mock-token');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Cannot unlink Google account without a password set');
    });

    it('should successfully unlink Google account', async () => {
      const mockUser = {
        id: 'user-123',
        email: 'test@example.com',
        role: 'USER',
      };

      const { PrismaClient } = require('@prisma/client');
      const mockPrisma = new PrismaClient();
      
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-123',
        passwordHash: 'hashed-password',
        profile: {
          preferences: { googleId: 'google-123', authProvider: 'google' },
        },
      });

      mockPrisma.profile.update.mockResolvedValue({});

      jest.spyOn(passport, 'authenticate').mockImplementation(
        () => (req: any, res: any, next: any) => {
          req.user = mockUser;
          next();
        }
      );

      const response = await request(app)
        .delete('/unlink/google')
        .set('Authorization', 'Bearer mock-token');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Google account unlinked successfully');
    });
  });

  describe('GET /status', () => {
    it('should return OAuth status', async () => {
      const mockUser = {
        id: 'user-123',
        email: 'test@example.com',
        role: 'USER',
      };

      const { PrismaClient } = require('@prisma/client');
      const mockPrisma = new PrismaClient();
      
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        passwordHash: 'hashed-password',
        profile: {
          preferences: { googleId: 'google-123' },
        },
      });

      jest.spyOn(passport, 'authenticate').mockImplementation(
        () => (req: any, res: any, next: any) => {
          req.user = mockUser;
          next();
        }
      );

      const response = await request(app)
        .get('/status')
        .set('Authorization', 'Bearer mock-token');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        google: {
          linked: true,
          email: 'test@example.com',
        },
        hasPassword: true,
      });
    });
  });
});