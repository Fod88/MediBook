import apiClient, { ApiError, extractData, isMockMode } from './apiClient';
import { generateId, mockDb } from './mockStore';
import { storage } from '../utils/storage';
import { getUserRoles, USER_ROLES } from '../constants/roles';

function normalizeUser(rawUser) {
  if (!rawUser) return null;
  const id = rawUser.id || rawUser._id;
  const roles = getUserRoles(rawUser);
  const verified = Boolean(rawUser.emailVerified ?? rawUser.isEmailVerified);
  return {
    ...rawUser,
    id,
    emailVerified: verified,
    isEmailVerified: verified,
    roles: roles.length > 0 ? roles : [USER_ROLES.PATIENT],
  };
}

/**
 * Auth & Account Service
 * Verified backend routes:
 * POST /auth/register (no role field, no JWT returned)
 * POST /auth/login
 * GET  /auth/me
 * PATCH /auth/me (name, phone only)
 * PATCH /auth/change-password
 * POST /auth/email-verification/request (authenticated, empty body)
 * POST /auth/email-verification/verify ({ token })
 * POST /auth/forgot-password ({ email })
 * POST /auth/reset-password ({ token, newPassword })
 */
export const authService = {
  async login({ email, password }) {
    if (isMockMode()) {
      const normalized = String(email || '').trim().toLowerCase();
      const user = mockDb.users.find((u) => u.email.toLowerCase() === normalized);
      if (!user || !password || password.length < 6) {
        throw new ApiError({ status: 401, code: 'UNAUTHORIZED', message: 'Invalid credentials' });
      }
      if (!user.isActive) {
        throw new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Account suspended' });
      }
      const normalizedUser = normalizeUser(user);
      return { token: `mock_jwt_${normalizedUser.id}_${Date.now()}`, user: normalizedUser };
    }

    const res = await apiClient.post('/auth/login', { email, password });
    const inner = extractData(res, res);
    const token = res?.token || inner?.token;
    const rawUser = res?.user || inner?.user || (inner?.email ? inner : null);
    return {
      token,
      user: normalizeUser(rawUser),
    };
  },

  async register({ name, email, password, phone }) {
    const payload = {
      name,
      email,
      password,
      ...(phone ? { phone } : {}),
    };

    if (isMockMode()) {
      const normalized = String(email || '').trim().toLowerCase();
      if (mockDb.users.some((u) => u.email.toLowerCase() === normalized)) {
        throw new ApiError({ status: 409, code: 'EMAIL_EXISTS', message: 'Email already registered' });
      }
      const user = normalizeUser({
        id: generateId('usr'),
        name,
        email: normalized,
        phone: phone || '',
        roles: [USER_ROLES.PATIENT],
        isEmailVerified: false,
        isActive: true,
        createdAt: new Date().toISOString(),
      });
      mockDb.users.push(user);
      return { user };
    }

    const res = await apiClient.post('/auth/register', payload);
    const inner = extractData(res, res);
    const rawUser = res?.user || inner?.user || inner;
    return { user: normalizeUser(rawUser) };
  },

  async getCurrentUser() {
    if (isMockMode()) {
      const stored = storage.getUser();
      if (!stored) {
        throw new ApiError({ status: 401, code: 'UNAUTHORIZED', message: 'Not authenticated' });
      }
      return { user: normalizeUser(stored) };
    }

    const res = await apiClient.get('/auth/me');
    const inner = extractData(res, res);
    const rawUser = res?.user || inner?.user || inner;
    return { user: normalizeUser(rawUser) };
  },

  async updateProfile({ name, phone }) {
    const payload = {
      name,
      ...(phone !== undefined ? { phone } : {}),
    };

    if (isMockMode()) {
      const stored = storage.getUser();
      if (!stored) throw new ApiError({ status: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
      const updated = normalizeUser({ ...stored, ...payload });
      const idx = mockDb.users.findIndex((u) => (u.id || u._id) === updated.id);
      if (idx !== -1) mockDb.users[idx] = updated;
      storage.setUser(updated);
      return { user: updated };
    }

    const res = await apiClient.patch('/auth/me', payload);
    const inner = extractData(res, res);
    const rawUser = res?.user || inner?.user || inner;
    return { user: normalizeUser(rawUser) };
  },

  async changePassword({ currentPassword, newPassword }) {
    if (isMockMode()) {
      return { message: 'Password updated successfully' };
    }
    return apiClient.patch('/auth/change-password', { currentPassword, newPassword });
  },

  async requestEmailVerification() {
    if (isMockMode()) {
      return { message: 'Verification instructions sent to your email' };
    }
    return apiClient.post('/auth/email-verification/request');
  },

  async verifyEmail(token) {
    if (isMockMode()) {
      if (!token || token === 'invalid') {
        throw new ApiError({ status: 400, code: 'INVALID_TOKEN', message: 'Invalid or expired token' });
      }
      const stored = storage.getUser();
      if (stored) {
        const updated = normalizeUser({ ...stored, isEmailVerified: true });
        storage.setUser(updated);
      }
      return { verified: true, message: 'Email verified' };
    }
    return apiClient.post('/auth/email-verification/verify', { token });
  },

  async forgotPassword(email) {
    if (isMockMode()) {
      return { message: 'Reset instructions sent if email exists', email };
    }
    return apiClient.post('/auth/forgot-password', { email });
  },

  async resetPassword({ token, newPassword }) {
    if (isMockMode()) {
      if (!token || token.length < 4) {
        throw new ApiError({ status: 400, code: 'INVALID_TOKEN', message: 'Invalid reset token' });
      }
      return { message: 'Password reset completed' };
    }
    return apiClient.post('/auth/reset-password', { token, newPassword });
  },

  // No backend /auth/logout endpoint exists; clear local auth state only.
  logout() {
    storage.clearAuth();
  },
};
