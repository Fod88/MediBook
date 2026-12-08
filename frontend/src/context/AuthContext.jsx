import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authService } from '../services/authService';
import { storage } from '../utils/storage';
import { getPrimaryRole, getUserRoles, hasAnyRole, hasRole } from '../constants/roles';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => storage.getUser());
  const [loading, setLoading] = useState(Boolean(storage.getToken() && !storage.getUser()));
  const [sessionError, setSessionError] = useState(null);

  const refreshUser = useCallback(async () => {
    const token = storage.getToken();
    if (!token) {
      setUser(null);
      setSessionError(null);
      setLoading(false);
      return null;
    }
    try {
      const res = await authService.getCurrentUser();
      if (res?.user && (res.user.id || res.user._id)) {
        storage.setUser(res.user);
        setUser(res.user);
        setSessionError(null);
        return res.user;
      }
      // Token returned no valid user object
      storage.clearAuth();
      setUser(null);
      setSessionError(null);
      return null;
    } catch (err) {
      if (err?.status === 401 || err?.code === 'UNAUTHORIZED') {
        storage.clearAuth();
        setUser(null);
        setSessionError(null);
      } else {
        // Preserve stored token and cached user during temporary backend/network outages (0, 500, 503, etc.)
        setSessionError(err);
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
    const onUnauthorized = () => {
      storage.clearAuth();
      setUser(null);
      setSessionError(null);
    };
    window.addEventListener('medibook:unauthorized', onUnauthorized);
    return () => window.removeEventListener('medibook:unauthorized', onUnauthorized);
  }, [refreshUser]);

  const login = async (credentials) => {
    const res = await authService.login(credentials);
    if (res?.token) storage.setToken(res.token);
    if (res?.user) {
      storage.setUser(res.user);
      setUser(res.user);
    }
    setSessionError(null);
    return res;
  };

  // Registration does NOT return a JWT token or authenticate the user automatically.
  const register = async (payload) => {
    return authService.register(payload);
  };

  const logout = () => {
    authService.logout();
    setUser(null);
    setSessionError(null);
  };

  const updateUserState = (updated) => {
    storage.setUser(updated);
    setUser(updated);
  };

  const userRoles = getUserRoles(user);

  return (
    <AuthContext.Provider
      value={{
        user,
        userRoles,
        primaryRole: getPrimaryRole(user),
        hasRole: (role) => hasRole(user, role),
        hasAnyRole: (roles) => hasAnyRole(user, roles),
        isAuthenticated: Boolean(user && storage.getToken()),
        loading,
        sessionError,
        login,
        register,
        logout,
        refreshUser,
        updateUserState,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
