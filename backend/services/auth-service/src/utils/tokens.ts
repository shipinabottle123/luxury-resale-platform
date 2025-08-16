import jwt from 'jsonwebtoken';
import { prisma } from '../index';
import { config } from '../config';
import crypto from 'crypto';

export interface TokenPayload {
  id: string;
  email: string;
  role: string;
}

export const generateAccessToken = (payload: TokenPayload): string => {
  return jwt.sign(payload as object, config.JWT_SECRET, {
    expiresIn: config.JWT_EXPIRY,
  } as jwt.SignOptions);
};

export const generateRefreshToken = (): string => {
  return crypto.randomBytes(32).toString('hex');
};

export const generateTokens = async (userId: string | TokenPayload) => {
  let user: { id: string; email: string; role: string };
  
  // Handle both userId string and TokenPayload object
  if (typeof userId === 'string') {
    // Get user data for token payload
    const dbUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true },
    });
    
    if (!dbUser) {
      throw new Error('User not found');
    }
    
    user = dbUser;
  } else {
    // userId is actually a TokenPayload
    user = {
      id: userId.userId || userId.id,
      email: userId.email,
      role: userId.role,
    };
  }
  
  // Generate access token
  const accessToken = generateAccessToken({
    id: user.id,
    email: user.email,
    role: user.role,
  });
  
  // Generate refresh token
  const refreshToken = generateRefreshToken();
  
  // Calculate expiry times
  const refreshTokenExpiry = new Date();
  refreshTokenExpiry.setDate(refreshTokenExpiry.getDate() + 7); // 7 days
  
  // Store refresh token in database
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      token: refreshToken,
      expiresAt: refreshTokenExpiry,
    },
  });
  
  return {
    accessToken,
    refreshToken,
  };
};

export const verifyAccessToken = (token: string): TokenPayload => {
  try {
    return jwt.verify(token, config.JWT_SECRET) as TokenPayload;
  } catch (error) {
    throw new Error('Invalid or expired token');
  }
};

export const revokeRefreshToken = async (token: string): Promise<void> => {
  await prisma.refreshToken.delete({
    where: { token },
  });
};

export const revokeAllUserTokens = async (userId: string): Promise<void> => {
  await prisma.refreshToken.deleteMany({
    where: { userId },
  });
  
  await prisma.session.deleteMany({
    where: { userId },
  });
};