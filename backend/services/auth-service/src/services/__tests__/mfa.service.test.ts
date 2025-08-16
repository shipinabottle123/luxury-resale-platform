import { mfaService } from '../mfa.service';
import speakeasy from 'speakeasy';

// Mock dependencies
jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn().mockImplementation(() => ({
    mfaSettings: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
    },
  })),
}));

jest.mock('../../utils/logger');

describe('MfaService', () => {
  let mockPrisma: any;

  beforeEach(() => {
    jest.clearAllMocks();
    const { PrismaClient } = require('@prisma/client');
    mockPrisma = new PrismaClient();
  });

  describe('setupMfa', () => {
    it('should generate MFA secret and QR code', async () => {
      const userId = 'user-123';
      const mockUser = {
        id: userId,
        email: 'test@example.com',
      };

      mockPrisma.mfaSettings.findUnique.mockResolvedValue(null);
      mockPrisma.user.findUnique.mockResolvedValue(mockUser);
      mockPrisma.mfaSettings.create.mockResolvedValue({});

      const result = await mfaService.setupMfa(userId);

      expect(result).toHaveProperty('secret');
      expect(result).toHaveProperty('qrCodeUrl');
      expect(result).toHaveProperty('backupCodes');
      expect(result.backupCodes).toHaveLength(10);
      expect(result.qrCodeUrl).toContain('data:image/png');
    });

    it('should throw error if MFA already enabled', async () => {
      const userId = 'user-123';

      mockPrisma.mfaSettings.findUnique.mockResolvedValue({
        userId,
        enabled: true,
      });

      await expect(mfaService.setupMfa(userId)).rejects.toThrow(
        'MFA is already enabled for this user'
      );
    });
  });

  describe('verifyAndEnableMfa', () => {
    it('should enable MFA with valid token', async () => {
      const userId = 'user-123';
      const secret = speakeasy.generateSecret();
      const token = speakeasy.totp({
        secret: secret.base32,
        encoding: 'base32',
      });

      // Mock encrypted secret (simplified for testing)
      const encryptedSecret = `mock:mock:${Buffer.from(secret.base32).toString('hex')}`;
      
      mockPrisma.mfaSettings.findUnique.mockResolvedValue({
        userId,
        secret: encryptedSecret,
        enabled: false,
      });

      mockPrisma.mfaSettings.update.mockResolvedValue({});

      // Mock the decrypt method to return the original secret
      jest.spyOn(mfaService as any, 'decrypt').mockReturnValue(secret.base32);

      const result = await mfaService.verifyAndEnableMfa(userId, token);

      expect(result).toBe(true);
      expect(mockPrisma.mfaSettings.update).toHaveBeenCalledWith({
        where: { userId },
        data: {
          enabled: true,
          verifiedAt: expect.any(Date),
        },
      });
    });

    it('should return false with invalid token', async () => {
      const userId = 'user-123';
      const secret = speakeasy.generateSecret();

      const encryptedSecret = `mock:mock:${Buffer.from(secret.base32).toString('hex')}`;
      
      mockPrisma.mfaSettings.findUnique.mockResolvedValue({
        userId,
        secret: encryptedSecret,
        enabled: false,
      });

      jest.spyOn(mfaService as any, 'decrypt').mockReturnValue(secret.base32);

      const result = await mfaService.verifyAndEnableMfa(userId, 'invalid');

      expect(result).toBe(false);
      expect(mockPrisma.mfaSettings.update).not.toHaveBeenCalled();
    });
  });

  describe('verifyMfaToken', () => {
    it('should verify valid TOTP token', async () => {
      const userId = 'user-123';
      const secret = speakeasy.generateSecret();
      const token = speakeasy.totp({
        secret: secret.base32,
        encoding: 'base32',
      });

      const encryptedSecret = `mock:mock:${Buffer.from(secret.base32).toString('hex')}`;
      
      mockPrisma.mfaSettings.findUnique.mockResolvedValue({
        userId,
        secret: encryptedSecret,
        enabled: true,
        backupCodes: [],
      });

      jest.spyOn(mfaService as any, 'decrypt').mockReturnValue(secret.base32);

      const result = await mfaService.verifyMfaToken(userId, token);

      expect(result).toBe(true);
    });

    it('should verify valid backup code', async () => {
      const userId = 'user-123';
      const backupCode = 'ABCD1234';
      const encryptedBackupCode = `mock:mock:${Buffer.from(backupCode).toString('hex')}`;

      mockPrisma.mfaSettings.findUnique.mockResolvedValue({
        userId,
        secret: 'encrypted-secret',
        enabled: true,
        backupCodes: [encryptedBackupCode],
      });

      mockPrisma.mfaSettings.update.mockResolvedValue({});

      jest.spyOn(mfaService as any, 'decrypt')
        .mockImplementation((data: string) => {
          if (data === encryptedBackupCode) return backupCode;
          return 'decrypted-secret';
        });

      const result = await mfaService.verifyMfaToken(userId, backupCode);

      expect(result).toBe(true);
      expect(mockPrisma.mfaSettings.update).toHaveBeenCalledWith({
        where: { userId },
        data: {
          backupCodes: [],
          lastUsedBackupAt: expect.any(Date),
        },
      });
    });
  });

  describe('disableMfa', () => {
    it('should disable MFA for user', async () => {
      const userId = 'user-123';

      mockPrisma.mfaSettings.update.mockResolvedValue({});

      await mfaService.disableMfa(userId);

      expect(mockPrisma.mfaSettings.update).toHaveBeenCalledWith({
        where: { userId },
        data: {
          enabled: false,
          secret: null,
          backupCodes: [],
          verifiedAt: null,
        },
      });
    });
  });

  describe('regenerateBackupCodes', () => {
    it('should generate new backup codes', async () => {
      const userId = 'user-123';

      mockPrisma.mfaSettings.findUnique.mockResolvedValue({
        userId,
        enabled: true,
      });

      mockPrisma.mfaSettings.update.mockResolvedValue({});

      const result = await mfaService.regenerateBackupCodes(userId);

      expect(result).toHaveLength(10);
      expect(mockPrisma.mfaSettings.update).toHaveBeenCalled();
    });

    it('should throw error if MFA not enabled', async () => {
      const userId = 'user-123';

      mockPrisma.mfaSettings.findUnique.mockResolvedValue({
        userId,
        enabled: false,
      });

      await expect(mfaService.regenerateBackupCodes(userId)).rejects.toThrow(
        'MFA not enabled for this user'
      );
    });
  });

  describe('isMfaEnabled', () => {
    it('should return true if MFA enabled', async () => {
      const userId = 'user-123';

      mockPrisma.mfaSettings.findUnique.mockResolvedValue({
        userId,
        enabled: true,
      });

      const result = await mfaService.isMfaEnabled(userId);

      expect(result).toBe(true);
    });

    it('should return false if MFA not enabled', async () => {
      const userId = 'user-123';

      mockPrisma.mfaSettings.findUnique.mockResolvedValue({
        userId,
        enabled: false,
      });

      const result = await mfaService.isMfaEnabled(userId);

      expect(result).toBe(false);
    });

    it('should return false if no MFA settings', async () => {
      const userId = 'user-123';

      mockPrisma.mfaSettings.findUnique.mockResolvedValue(null);

      const result = await mfaService.isMfaEnabled(userId);

      expect(result).toBe(false);
    });
  });
});