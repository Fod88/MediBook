const TOKEN_KEY = 'medibook_access_token';
const USER_KEY = 'medibook_user';
const LANG_KEY = 'medibook_language';
const MOCK_MODE_KEY = 'medibook_mock_mode';

export const storage = {
  getToken() {
    return localStorage.getItem(TOKEN_KEY);
  },
  setToken(token) {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  },
  getUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  setUser(user) {
    if (user) {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_KEY);
    }
  },
  clearAuth() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },
  getLanguage() {
    return localStorage.getItem(LANG_KEY) || 'ar';
  },
  setLanguage(lang) {
    localStorage.setItem(LANG_KEY, lang);
  },
  getMockModeOverride() {
    const val = localStorage.getItem(MOCK_MODE_KEY);
    if (val === 'true') return true;
    if (val === 'false') return false;
    return null;
  },
  setMockModeOverride(enabled) {
    if (enabled === null) {
      localStorage.removeItem(MOCK_MODE_KEY);
    } else {
      localStorage.setItem(MOCK_MODE_KEY, String(enabled));
    }
  },
};
