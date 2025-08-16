import { Router, Request, Response } from 'express';
import passport from 'passport';
import { mfaService } from '../services/mfa.service';
import { logger } from '../utils/logger';
import { generateTokens } from '../utils/tokens';

const router = Router();

interface AuthUser {
  id: string;
  email: string;
  role: string;
}

/**
 * Setup MFA for authenticated user
 * POST /api/v1/auth/mfa/setup
 */
router.post(
  '/setup',
  passport.authenticate('jwt', { session: false }),
  async (req: Request, res: Response) => {
    try {
      const user = req.user as AuthUser;
      
      const { secret, qrCodeUrl, backupCodes } = await mfaService.setupMfa(user.id);
      
      res.json({
        success: true,
        data: {
          secret,
          qrCodeUrl,
          backupCodes,
          message: 'Scan the QR code with your authenticator app and verify with a code to enable MFA',
        },
      });
    } catch (error: any) {
      logger.error('MFA setup error', error);
      res.status(400).json({
        success: false,
        error: error.message || 'Failed to setup MFA',
      });
    }
  }
);

/**
 * Verify and enable MFA
 * POST /api/v1/auth/mfa/verify
 */
router.post(
  '/verify',
  passport.authenticate('jwt', { session: false }),
  async (req: Request, res: Response) => {
    try {
      const user = req.user as AuthUser;
      const { token } = req.body;
      
      if (!token) {
        return res.status(400).json({
          success: false,
          error: 'Verification token required',
        });
      }
      
      const verified = await mfaService.verifyAndEnableMfa(user.id, token);
      
      if (!verified) {
        return res.status(400).json({
          success: false,
          error: 'Invalid verification code',
        });
      }
      
      res.json({
        success: true,
        message: 'MFA has been successfully enabled',
      });
    } catch (error: any) {
      logger.error('MFA verification error', error);
      res.status(400).json({
        success: false,
        error: error.message || 'Failed to verify MFA',
      });
    }
  }
);

/**
 * Verify MFA token during login
 * POST /api/v1/auth/mfa/authenticate
 */
router.post('/authenticate', async (req: Request, res: Response) => {
  try {
    const { userId, token, tempToken } = req.body;
    
    if (!userId || !token || !tempToken) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields',
      });
    }
    
    // Verify temporary token (issued after password verification)
    // In production, verify this token properly
    
    const verified = await mfaService.verifyMfaToken(userId, token);
    
    if (!verified) {
      return res.status(401).json({
        success: false,
        error: 'Invalid MFA code',
      });
    }
    
    // Generate full access tokens after MFA verification
    const tokens = await generateTokens(userId);
    
    res.json({
      success: true,
      data: {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      },
    });
  } catch (error: any) {
    logger.error('MFA authentication error', error);
    res.status(400).json({
      success: false,
      error: error.message || 'MFA authentication failed',
    });
  }
});

/**
 * Disable MFA
 * DELETE /api/v1/auth/mfa/disable
 */
router.delete(
  '/disable',
  passport.authenticate('jwt', { session: false }),
  async (req: Request, res: Response) => {
    try {
      const user = req.user as AuthUser;
      const { password, token } = req.body;
      
      if (!password || !token) {
        return res.status(400).json({
          success: false,
          error: 'Password and MFA token required to disable MFA',
        });
      }
      
      // Verify MFA token before disabling
      const verified = await mfaService.verifyMfaToken(user.id, token);
      
      if (!verified) {
        return res.status(401).json({
          success: false,
          error: 'Invalid MFA code',
        });
      }
      
      // TODO: Verify password before disabling MFA
      
      await mfaService.disableMfa(user.id);
      
      res.json({
        success: true,
        message: 'MFA has been disabled',
      });
    } catch (error: any) {
      logger.error('MFA disable error', error);
      res.status(400).json({
        success: false,
        error: error.message || 'Failed to disable MFA',
      });
    }
  }
);

/**
 * Regenerate backup codes
 * POST /api/v1/auth/mfa/backup-codes
 */
router.post(
  '/backup-codes',
  passport.authenticate('jwt', { session: false }),
  async (req: Request, res: Response) => {
    try {
      const user = req.user as AuthUser;
      const { token } = req.body;
      
      if (!token) {
        return res.status(400).json({
          success: false,
          error: 'MFA token required',
        });
      }
      
      // Verify MFA token before regenerating codes
      const verified = await mfaService.verifyMfaToken(user.id, token);
      
      if (!verified) {
        return res.status(401).json({
          success: false,
          error: 'Invalid MFA code',
        });
      }
      
      const backupCodes = await mfaService.regenerateBackupCodes(user.id);
      
      res.json({
        success: true,
        data: {
          backupCodes,
          message: 'New backup codes generated. Please save them securely.',
        },
      });
    } catch (error: any) {
      logger.error('Backup code regeneration error', error);
      res.status(400).json({
        success: false,
        error: error.message || 'Failed to regenerate backup codes',
      });
    }
  }
);

/**
 * Check MFA status
 * GET /api/v1/auth/mfa/status
 */
router.get(
  '/status',
  passport.authenticate('jwt', { session: false }),
  async (req: Request, res: Response) => {
    try {
      const user = req.user as AuthUser;
      
      const enabled = await mfaService.isMfaEnabled(user.id);
      
      res.json({
        success: true,
        data: {
          enabled,
        },
      });
    } catch (error: any) {
      logger.error('MFA status check error', error);
      res.status(400).json({
        success: false,
        error: error.message || 'Failed to check MFA status',
      });
    }
  }
);

export default router;