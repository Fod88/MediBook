import axios from 'axios';
import { storage } from '../utils/storage';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api';

// Mock mode must be explicitly enabled via VITE_USE_MOCK_DATA=true.
// Never silently fall back to mock data when the real API is unavailable.
export function isMockMode() {
  return import.meta.env.VITE_USE_MOCK_DATA === 'true';
}

export class ApiError extends Error {
  constructor({
    status = 500,
    code = 'UNKNOWN_ERROR',
    message = '',
    retryAfter = null,
    details = null,
  }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
    this.details = details;
  }
}

export function extractData(response, fallback = null) {
  if (response && typeof response === 'object' && 'data' in response) {
    return response.data ?? fallback;
  }
  return response ?? fallback;
}

export function extractPagination(response) {
  if (!response || typeof response !== 'object') return null;
  return response.pagination || response.meta || null;
}

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use(
  (config) => {
    const token = storage.getToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    config.headers['Accept-Language'] = storage.getLanguage();
    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => {
    if (!error.response) {
      return Promise.reject(
        new ApiError({
          status: 0,
          code: 'NETWORK_ERROR',
          message: error.message || 'Network error',
        })
      );
    }

    const { status, data, headers, config } = error.response;
    const requestUrl = String(config?.url || '');
    const isAuthCredentialAttempt =
      requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');

    const retryAfterHeader = headers?.['retry-after'];
    const retryAfter =
      data?.retryAfter ||
      (retryAfterHeader ? parseInt(retryAfterHeader, 10) : null) ||
      (status === 429 ? 60 : null);

    let code = data?.code || 'API_ERROR';
    if (status === 401) {
      code = 'UNAUTHORIZED';
      // Clear session only when backend rejects a session token (not on login/register credential mistakes)
      if (!isAuthCredentialAttempt) {
        storage.clearAuth();
        window.dispatchEvent(new CustomEvent('medibook:unauthorized'));
      }
    } else if (status === 403) {
      code = 'FORBIDDEN';
    } else if (status === 404) {
      code = 'NOT_FOUND';
    } else if (status === 409) {
      code = 'SLOT_CONFLICT';
    } else if (status === 422) {
      code = 'VALIDATION_ERROR';
    } else if (status === 429) {
      code = 'RATE_LIMITED';
    } else if (status >= 500) {
      code = 'SERVER_ERROR';
    }

    const backendMessage =
      data?.message ||
      data?.error ||
      (Array.isArray(data?.errors) && data.errors[0]?.message) ||
      error.message;

    return Promise.reject(
      new ApiError({
        status,
        code,
        message: backendMessage,
        retryAfter,
        details: data?.errors || data?.details || null,
      })
    );
  }
);

export default apiClient;
