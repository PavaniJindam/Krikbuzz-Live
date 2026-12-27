import { createContext, useContext, useState, useCallback, useMemo } from 'react';
import { api } from '../api/client.js';

const STORAGE_KEY = 'krikbuzz_auth_v1';

function readStoredAuth() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { token: null, user: null };
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.token === 'string' && parsed.user) {
      return { token: parsed.token, user: parsed.user };
    }
  } catch {
    // Ignore malformed localStorage data
  }
  return { token: null, user: null };
}

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(readStoredAuth);

  const persistAuth = useCallback((nextAuth) => {
    setAuth(nextAuth);
    try {
      if (nextAuth.token && nextAuth.user) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextAuth));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Storage may be unavailable in restricted contexts
    }
  }, []);

  const login = useCallback(
    async ({ email, password }) => {
      const data = await api.login({ email, password });
      persistAuth({ token: data.token, user: data.user });
      return data.user;
    },
    [persistAuth]
  );

  const signup = useCallback(
    async ({ name, email, password }) => {
      const data = await api.signup({ name, email, password });
      persistAuth({ token: data.token, user: data.user });
      return data.user;
    },
    [persistAuth]
  );

  const logout = useCallback(() => {
    persistAuth({ token: null, user: null });
  }, [persistAuth]);

  const value = useMemo(
    () => ({
      token: auth.token,
      user: auth.user,
      isAuthenticated: Boolean(auth.token && auth.user),
      isAdmin: auth.user?.role === 'admin',
      login,
      signup,
      logout,
    }),
    [auth, login, signup, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
}
