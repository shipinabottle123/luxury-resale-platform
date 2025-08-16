import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../index';
import { config } from '../config';
import { validateRegistration, validateLogin } from '../validators/auth';
import { logger } from '../utils/logger';
import { sendVerificationEmail } from '../utils/email';
import { generateTokens } from '../utils/tokens';
import { mfaService } from '../services/mfa.service';
import jwt from 'jsonwebtoken';

export const authRouter = Router();

// Register new user
authRouter.post('/register', async (req, res, next) => {
  try {
    const { error, value } = validateRegistration(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }
    
    const { email, password, firstName, lastName } = value;
    
    // Check if user exists
    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return res.status(409).json({ error: 'Email already registered' });
    }
    
    // Hash password
    const passwordHash = await bcrypt.hash(password, config.BCRYPT_ROUNDS);
    
    // Create user and profile
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        firstName,
        lastName,
        profile: {
          create: {},
        },
      },
      include: {
        profile: true,
      },
    });
    
    // Generate tokens
    const { accessToken, refreshToken } = await generateTokens(user.id);
    
    // Send verification email
    await sendVerificationEmail(user.email, user.id);
    
    logger.info(`New user registered: ${user.email}`);
    
    res.status(201).json({
      message: 'Registration successful. Please verify your email.',
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
      },
      accessToken,
      refreshToken,
    });
  } catch (error) {
    next(error);
  }
});

// Login
authRouter.post('/login', async (req, res, next) => {
  try {
    const { error, value } = validateLogin(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }
    
    const { email, password } = value;
    
    // Find user
    const user = await prisma.user.findUnique({
      where: { email },
      include: { profile: true },
    });
    
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.passwordHash);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    // Check if MFA is enabled
    const mfaEnabled = await mfaService.isMfaEnabled(user.id);
    
    if (mfaEnabled) {
      // Generate temporary token for MFA verification
      const tempToken = jwt.sign(
        { userId: user.id, type: 'mfa_pending' },
        config.JWT_SECRET,
        { expiresIn: '5m' }
      );
      
      logger.info(`MFA required for user: ${user.email}`);
      
      return res.json({
        requiresMfa: true,
        userId: user.id,
        tempToken,
        message: 'Please provide your MFA code',
      });
    }
    
    // Generate tokens
    const { accessToken, refreshToken } = await generateTokens(user.id);
    
    // Create session
    await prisma.session.create({
      data: {
        userId: user.id,
        token: accessToken,
        userAgent: req.headers['user-agent'] || '',
        ipAddress: req.ip || '',
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
      },
    });
    
    logger.info(`User logged in: ${user.email}`);
    
    res.json({
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        isVerified: user.isVerified,
      },
      accessToken,
      refreshToken,
    });
  } catch (error) {
    next(error);
  }
});

// Refresh token
authRouter.post('/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = req.body;
    
    if (!refreshToken) {
      return res.status(400).json({ error: 'Refresh token required' });
    }
    
    // Verify refresh token
    const storedToken = await prisma.refreshToken.findUnique({
      where: { token: refreshToken },
      include: { user: true },
    });
    
    if (!storedToken || storedToken.expiresAt < new Date()) {
      return res.status(401).json({ error: 'Invalid or expired refresh token' });
    }
    
    // Generate new tokens
    const { accessToken, refreshToken: newRefreshToken } = await generateTokens(storedToken.userId);
    
    // Delete old refresh token
    await prisma.refreshToken.delete({
      where: { id: storedToken.id },
    });
    
    res.json({
      accessToken,
      refreshToken: newRefreshToken,
    });
  } catch (error) {
    next(error);
  }
});

// Logout
authRouter.post('/logout', async (req, res, next) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    
    if (token) {
      // Delete session
      await prisma.session.deleteMany({
        where: { token },
      });
    }
    
    res.json({ message: 'Logged out successfully' });
  } catch (error) {
    next(error);
  }
});

// Verify email
authRouter.post('/verify-email', async (req, res, next) => {
  try {
    const { token } = req.body;
    
    if (!token) {
      return res.status(400).json({ error: 'Verification token required' });
    }
    
    // Verify token
    let decoded: any;
    try {
      decoded = jwt.verify(token, config.JWT_SECRET);
    } catch (err) {
      return res.status(401).json({ error: 'Invalid or expired verification token' });
    }
    
    if (decoded.type !== 'email-verification') {
      return res.status(401).json({ error: 'Invalid token type' });
    }
    
    // Update user verification status
    const user = await prisma.user.update({
      where: { id: decoded.userId },
      data: { isVerified: true },
    });
    
    logger.info(`Email verified for user: ${user.email}`);
    
    res.json({
      message: 'Email verified successfully',
      user: {
        id: user.id,
        email: user.email,
        isVerified: user.isVerified,
      },
    });
  } catch (error) {
    next(error);
  }
});

// Resend verification email
authRouter.post('/resend-verification', async (req, res, next) => {
  try {
    const { email } = req.body;
    
    if (!email) {
      return res.status(400).json({ error: 'Email required' });
    }
    
    // Find user
    const user = await prisma.user.findUnique({
      where: { email },
    });
    
    if (!user) {
      // Don't reveal if user exists
      return res.json({ message: 'If this email is registered, a verification email has been sent' });
    }
    
    if (user.isVerified) {
      return res.status(400).json({ error: 'Email already verified' });
    }
    
    // Send verification email
    await sendVerificationEmail(user.email, user.id);
    
    logger.info(`Verification email resent to: ${user.email}`);
    
    res.json({ message: 'Verification email sent' });
  } catch (error) {
    next(error);
  }
});

// Request password reset
authRouter.post('/request-password-reset', async (req, res, next) => {
  try {
    const { email } = req.body;
    
    if (!email) {
      return res.status(400).json({ error: 'Email required' });
    }
    
    // Find user
    const user = await prisma.user.findUnique({
      where: { email },
    });
    
    if (!user) {
      // Don't reveal if user exists
      return res.json({ message: 'If this email is registered, a password reset link has been sent' });
    }
    
    // Import sendPasswordResetEmail
    const { sendPasswordResetEmail } = await import('../utils/email');
    await sendPasswordResetEmail(user.email, user.id);
    
    logger.info(`Password reset requested for: ${user.email}`);
    
    res.json({ message: 'Password reset email sent' });
  } catch (error) {
    next(error);
  }
});

// Reset password
authRouter.post('/reset-password', async (req, res, next) => {
  try {
    const { token, newPassword } = req.body;
    
    if (!token || !newPassword) {
      return res.status(400).json({ error: 'Token and new password required' });
    }
    
    // Verify token
    let decoded: any;
    try {
      decoded = jwt.verify(token, config.JWT_SECRET);
    } catch (err) {
      return res.status(401).json({ error: 'Invalid or expired reset token' });
    }
    
    if (decoded.type !== 'password-reset') {
      return res.status(401).json({ error: 'Invalid token type' });
    }
    
    // Validate password strength
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }
    
    // Hash new password
    const passwordHash = await bcrypt.hash(newPassword, config.BCRYPT_ROUNDS);
    
    // Update user password
    const user = await prisma.user.update({
      where: { id: decoded.userId },
      data: { passwordHash },
    });
    
    // Invalidate all existing sessions
    await prisma.session.deleteMany({
      where: { userId: user.id },
    });
    
    // Invalidate all refresh tokens
    await prisma.refreshToken.deleteMany({
      where: { userId: user.id },
    });
    
    logger.info(`Password reset for user: ${user.email}`);
    
    res.json({ message: 'Password reset successfully' });
  } catch (error) {
    next(error);
  }
});