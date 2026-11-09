import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthResponse, LoginInput, RegisterInput, UserDto } from '@learnarena/shared';
import { api, refreshSession, setAccessToken, setSessionExpiredHandler } from '../../lib/api';

interface AuthState {
  user: UserDto | null;
  /** Ilova ochilganda sessiya tiklanayotgan payt */
  loading: boolean;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserDto | null>(null);
  const [loading, setLoading] = useState(true);

  // Sahifa ochilganda cookie'dagi refresh token bilan sessiyani tiklaymiz
  useEffect(() => {
    let alive = true;
    refreshSession().then((s) => {
      if (!alive) return;
      setUser(s?.user ?? null);
      setLoading(false);
    });
    setSessionExpiredHandler(() => setUser(null));
    return () => {
      alive = false;
      setSessionExpiredHandler(null);
    };
  }, []);

  const apply = (data: AuthResponse) => {
    setAccessToken(data.accessToken);
    setUser(data.user);
  };

  const login = useCallback(async (input: LoginInput) => {
    apply((await api.post<AuthResponse>('/auth/login', input)).data);
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    apply((await api.post<AuthResponse>('/auth/register', input)).data);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      // Server javob bermasa ham mijoz tomonda chiqamiz
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const value = useMemo(() => ({ user, loading, login, register, logout }), [user, loading, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth AuthProvider ichida ishlatilishi kerak');
  return ctx;
}
