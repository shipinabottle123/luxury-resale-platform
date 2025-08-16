import { apiClient } from './client';
import Cookies from 'js-cookie';

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterData {
  email: string;
  password: string;
  name: string;
}

export interface AuthResponse {
  user: {
    id: string;
    email: string;
    name: string;
    role: 'USER' | 'PREMIUM' | 'ADMIN';
  };
  token: string;
  refreshToken: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'USER' | 'PREMIUM' | 'ADMIN';
  avatar?: string;
  createdAt: string;
}

class AuthService {
  async login(credentials: LoginCredentials): Promise<AuthResponse> {
    const { data } = await apiClient.post<AuthResponse>('/auth/login', credentials);
    this.setTokens(data.token, data.refreshToken);
    return data;
  }

  async register(userData: RegisterData): Promise<AuthResponse> {
    const { data } = await apiClient.post<AuthResponse>('/auth/register', userData);
    this.setTokens(data.token, data.refreshToken);
    return data;
  }

  async logout(): Promise<void> {
    try {
      await apiClient.post('/auth/logout');
    } finally {
      this.clearTokens();
    }
  }

  async getCurrentUser(): Promise<User> {
    const { data } = await apiClient.get<User>('/auth/me');
    return data;
  }

  async refreshToken(): Promise<string> {
    const refreshToken = Cookies.get('refresh-token');
    if (!refreshToken) {
      throw new Error('No refresh token available');
    }

    const { data } = await apiClient.post<{ token: string }>('/auth/refresh', {
      refreshToken,
    });

    Cookies.set('auth-token', data.token, { expires: 1 }); // 1 day
    return data.token;
  }

  async updateProfile(updates: Partial<User>): Promise<User> {
    const { data } = await apiClient.patch<User>('/auth/profile', updates);
    return data;
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await apiClient.post('/auth/change-password', {
      currentPassword,
      newPassword,
    });
  }

  async requestPasswordReset(email: string): Promise<void> {
    await apiClient.post('/auth/forgot-password', { email });
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    await apiClient.post('/auth/reset-password', {
      token,
      newPassword,
    });
  }

  private setTokens(token: string, refreshToken: string): void {
    Cookies.set('auth-token', token, { expires: 1 }); // 1 day
    Cookies.set('refresh-token', refreshToken, { expires: 7 }); // 7 days
  }

  private clearTokens(): void {
    Cookies.remove('auth-token');
    Cookies.remove('refresh-token');
  }

  isAuthenticated(): boolean {
    return !!Cookies.get('auth-token');
  }

  getToken(): string | undefined {
    return Cookies.get('auth-token');
  }
}

export const authService = new AuthService();