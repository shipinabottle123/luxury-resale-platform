import nodemailer from 'nodemailer';
import { config } from '../config';
import { logger } from './logger';
import jwt from 'jsonwebtoken';

// Create reusable transporter
const transporter = nodemailer.createTransport({
  host: config.SMTP_HOST,
  port: config.SMTP_PORT,
  secure: config.SMTP_PORT === 465,
  auth: {
    user: config.SMTP_USER,
    pass: config.SMTP_PASS,
  },
});

// Verify transporter configuration
transporter.verify((error: Error | null) => {
  if (error) {
    logger.error('Email transporter verification failed:', error);
  } else {
    logger.info('Email transporter ready');
  }
});

export const sendVerificationEmail = async (email: string, userId: string): Promise<void> => {
  try {
    // Generate verification token
    const verificationToken = jwt.sign(
      { userId, type: 'email-verification' },
      config.JWT_SECRET,
      { expiresIn: '24h' }
    );
    
    const verificationUrl = `${config.FRONTEND_URL}/verify-email?token=${verificationToken}`;
    
    const mailOptions = {
      from: config.EMAIL_FROM,
      to: email,
      subject: 'Verify your email - Luxury Resale Platform',
      html: `
        <!DOCTYPE html>
        <html>
          <head>
            <style>
              body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
              .container { max-width: 600px; margin: 0 auto; padding: 20px; }
              .header { background: #000; color: #fff; padding: 20px; text-align: center; }
              .content { padding: 20px; background: #f9f9f9; }
              .button { display: inline-block; padding: 12px 30px; background: #000; color: #fff; text-decoration: none; border-radius: 4px; margin: 20px 0; }
              .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
            </style>
          </head>
          <body>
            <div class="container">
              <div class="header">
                <h1>Welcome to Luxury Resale</h1>
              </div>
              <div class="content">
                <h2>Verify Your Email Address</h2>
                <p>Thank you for joining Luxury Resale Platform. To complete your registration and start discovering amazing luxury items, please verify your email address.</p>
                <center>
                  <a href="${verificationUrl}" class="button">Verify Email</a>
                </center>
                <p>Or copy and paste this link into your browser:</p>
                <p style="word-break: break-all; color: #666;">${verificationUrl}</p>
                <p>This link will expire in 24 hours.</p>
              </div>
              <div class="footer">
                <p>If you didn't create an account, you can safely ignore this email.</p>
                <p>&copy; 2024 Luxury Resale Platform. All rights reserved.</p>
              </div>
            </div>
          </body>
        </html>
      `,
    };
    
    if (config.NODE_ENV === 'development') {
      logger.info('Verification email (dev mode):', { to: email, url: verificationUrl });
    } else {
      await transporter.sendMail(mailOptions);
      logger.info('Verification email sent:', { to: email });
    }
  } catch (error) {
    logger.error('Failed to send verification email:', error);
    // Don't throw error to prevent registration failure
  }
};

export const sendPasswordResetEmail = async (email: string, userId: string): Promise<void> => {
  try {
    const resetToken = jwt.sign(
      { userId, type: 'password-reset' },
      config.JWT_SECRET,
      { expiresIn: '1h' }
    );
    
    const resetUrl = `${config.FRONTEND_URL}/reset-password?token=${resetToken}`;
    
    const mailOptions = {
      from: config.EMAIL_FROM,
      to: email,
      subject: 'Password Reset Request - Luxury Resale Platform',
      html: `
        <!DOCTYPE html>
        <html>
          <head>
            <style>
              body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
              .container { max-width: 600px; margin: 0 auto; padding: 20px; }
              .header { background: #000; color: #fff; padding: 20px; text-align: center; }
              .content { padding: 20px; background: #f9f9f9; }
              .button { display: inline-block; padding: 12px 30px; background: #000; color: #fff; text-decoration: none; border-radius: 4px; margin: 20px 0; }
              .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
            </style>
          </head>
          <body>
            <div class="container">
              <div class="header">
                <h1>Password Reset Request</h1>
              </div>
              <div class="content">
                <h2>Reset Your Password</h2>
                <p>We received a request to reset your password. Click the button below to create a new password:</p>
                <center>
                  <a href="${resetUrl}" class="button">Reset Password</a>
                </center>
                <p>Or copy and paste this link into your browser:</p>
                <p style="word-break: break-all; color: #666;">${resetUrl}</p>
                <p>This link will expire in 1 hour.</p>
                <p>If you didn't request this, please ignore this email and your password will remain unchanged.</p>
              </div>
              <div class="footer">
                <p>&copy; 2024 Luxury Resale Platform. All rights reserved.</p>
              </div>
            </div>
          </body>
        </html>
      `,
    };
    
    if (config.NODE_ENV === 'development') {
      logger.info('Password reset email (dev mode):', { to: email, url: resetUrl });
    } else {
      await transporter.sendMail(mailOptions);
      logger.info('Password reset email sent:', { to: email });
    }
  } catch (error) {
    logger.error('Failed to send password reset email:', error);
    throw new Error('Failed to send password reset email');
  }
};