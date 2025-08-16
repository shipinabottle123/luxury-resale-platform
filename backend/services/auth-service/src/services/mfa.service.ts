import speakeasy from 'speakeasy';
import qrcode from 'qrcode';
import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';
import { config } from '../config';
import { logger } from '../utils/logger';

const prisma = new PrismaClient();

// Encryption for storing secrets
const algorithm = 'aes-256-gcm';
const secretKey = crypto.scryptSync(
  config.JWT_SECRET || 'default-key',
  'salt',
  32
);

export class MfaService {
  /**
   * Encrypt sensitive data
   */
  private encrypt(text: string): string {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(algorithm, secretKey, iv);
    
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    const authTag = cipher.getAuthTag();
    
    return iv.toString('hex') + ':' + authTag.toString('hex') + ':' + encrypted;
  }

  /**
   * Decrypt sensitive data
   */
  private decrypt(encryptedData: string): string {
    const parts = encryptedData.split(':');
    const iv = Buffer.from(parts[0], 'hex');
    const authTag = Buffer.from(parts[1], 'hex');
    const encrypted = parts[2];
    
    const decipher = crypto.createDecipheriv(algorithm, secretKey, iv);
    decipher.setAuthTag(authTag);
    
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    
    return decrypted;
  }

  /**
   * Generate backup codes
   */
  private generateBackupCodes(count: number = 10): string[] {
    const codes: string[] = [];
    for (let i = 0; i < count; i++) {
      // Generate 8-character alphanumeric codes
      const code = crypto.randomBytes(4).toString('hex').toUpperCase();
      codes.push(code);
    }
    return codes;
  }

  /**
   * Setup MFA for a user
   */
  async setupMfa(userId: string): Promise<{
    secret: string;
    qrCodeUrl: string;
    backupCodes: string[];
  }> {
    try {
      // Check if MFA is already set up
      const existingMfa = await prisma.mfaSettings.findUnique({
        where: { userId },
      });

      if (existingMfa?.enabled) {
        throw new Error('MFA is already enabled for this user');
      }

      // Get user details for the authenticator app label
      const user = await prisma.user.findUnique({
        where: { id: userId },
      });

      if (!user) {
        throw new Error('User not found');
      }

      // Generate secret
      const secret = speakeasy.generateSecret({
        name: `Luxury Resale (${user.email})`,
        issuer: 'Luxury Resale Platform',
        length: 32,
      });

      // Generate QR code
      const qrCodeUrl = await qrcode.toDataURL(secret.otpauth_url!);

      // Generate backup codes
      const backupCodes = this.generateBackupCodes();

      // Encrypt secret and backup codes
      const encryptedSecret = this.encrypt(secret.base32);
      const encryptedBackupCodes = backupCodes.map(code => this.encrypt(code));

      // Store MFA settings (not enabled yet - user needs to verify)
      if (existingMfa) {
        await prisma.mfaSettings.update({
          where: { userId },
          data: {
            secret: encryptedSecret,
            backupCodes: encryptedBackupCodes,
            enabled: false,
            verifiedAt: null,
          },
        });
      } else {
        await prisma.mfaSettings.create({
          data: {
            userId,
            secret: encryptedSecret,
            backupCodes: encryptedBackupCodes,
            enabled: false,
          },
        });
      }

      logger.info('MFA setup initiated', { userId });

      return {
        secret: secret.base32,
        qrCodeUrl,
        backupCodes,
      };
    } catch (error) {
      logger.error('MFA setup error', error);
      throw error;
    }
  }

  /**
   * Verify and enable MFA
   */
  async verifyAndEnableMfa(userId: string, token: string): Promise<boolean> {
    try {
      const mfaSettings = await prisma.mfaSettings.findUnique({
        where: { userId },
      });

      if (!mfaSettings || !mfaSettings.secret) {
        throw new Error('MFA not set up for this user');
      }

      if (mfaSettings.enabled) {
        throw new Error('MFA is already enabled');
      }

      // Decrypt and verify token
      const decryptedSecret = this.decrypt(mfaSettings.secret);
      const verified = speakeasy.totp.verify({
        secret: decryptedSecret,
        encoding: 'base32',
        token,
        window: 2, // Allow 2 time steps for clock skew
      });

      if (!verified) {
        return false;
      }

      // Enable MFA
      await prisma.mfaSettings.update({
        where: { userId },
        data: {
          enabled: true,
          verifiedAt: new Date(),
        },
      });

      logger.info('MFA enabled', { userId });
      return true;
    } catch (error) {
      logger.error('MFA verification error', error);
      throw error;
    }
  }

  /**
   * Verify MFA token
   */
  async verifyMfaToken(userId: string, token: string): Promise<boolean> {
    try {
      const mfaSettings = await prisma.mfaSettings.findUnique({
        where: { userId },
      });

      if (!mfaSettings || !mfaSettings.enabled || !mfaSettings.secret) {
        throw new Error('MFA not enabled for this user');
      }

      // Check if it's a backup code
      if (token.length === 8) {
        return await this.verifyBackupCode(userId, token);
      }

      // Verify TOTP token
      const decryptedSecret = this.decrypt(mfaSettings.secret);
      const verified = speakeasy.totp.verify({
        secret: decryptedSecret,
        encoding: 'base32',
        token,
        window: 2,
      });

      if (verified) {
        logger.info('MFA token verified', { userId });
      }

      return verified;
    } catch (error) {
      logger.error('MFA token verification error', error);
      throw error;
    }
  }

  /**
   * Verify backup code
   */
  private async verifyBackupCode(userId: string, code: string): Promise<boolean> {
    try {
      const mfaSettings = await prisma.mfaSettings.findUnique({
        where: { userId },
      });

      if (!mfaSettings || !mfaSettings.backupCodes.length) {
        return false;
      }

      // Check each backup code
      let matchedIndex = -1;
      for (let i = 0; i < mfaSettings.backupCodes.length; i++) {
        const decryptedCode = this.decrypt(mfaSettings.backupCodes[i]);
        if (decryptedCode === code.toUpperCase()) {
          matchedIndex = i;
          break;
        }
      }

      if (matchedIndex === -1) {
        return false;
      }

      // Remove used backup code
      const newBackupCodes = mfaSettings.backupCodes.filter(
        (_, index) => index !== matchedIndex
      );

      await prisma.mfaSettings.update({
        where: { userId },
        data: {
          backupCodes: newBackupCodes,
          lastUsedBackupAt: new Date(),
        },
      });

      logger.info('Backup code used', { userId });
      return true;
    } catch (error) {
      logger.error('Backup code verification error', error);
      return false;
    }
  }

  /**
   * Disable MFA
   */
  async disableMfa(userId: string): Promise<void> {
    try {
      await prisma.mfaSettings.update({
        where: { userId },
        data: {
          enabled: false,
          secret: null,
          backupCodes: [],
          verifiedAt: null,
        },
      });

      logger.info('MFA disabled', { userId });
    } catch (error) {
      logger.error('MFA disable error', error);
      throw error;
    }
  }

  /**
   * Regenerate backup codes
   */
  async regenerateBackupCodes(userId: string): Promise<string[]> {
    try {
      const mfaSettings = await prisma.mfaSettings.findUnique({
        where: { userId },
      });

      if (!mfaSettings || !mfaSettings.enabled) {
        throw new Error('MFA not enabled for this user');
      }

      const newBackupCodes = this.generateBackupCodes();
      const encryptedBackupCodes = newBackupCodes.map(code => this.encrypt(code));

      await prisma.mfaSettings.update({
        where: { userId },
        data: {
          backupCodes: encryptedBackupCodes,
        },
      });

      logger.info('Backup codes regenerated', { userId });
      return newBackupCodes;
    } catch (error) {
      logger.error('Backup code regeneration error', error);
      throw error;
    }
  }

  /**
   * Check if user has MFA enabled
   */
  async isMfaEnabled(userId: string): Promise<boolean> {
    try {
      const mfaSettings = await prisma.mfaSettings.findUnique({
        where: { userId },
      });

      return mfaSettings?.enabled || false;
    } catch (error) {
      logger.error('MFA check error', error);
      return false;
    }
  }
}

export const mfaService = new MfaService();