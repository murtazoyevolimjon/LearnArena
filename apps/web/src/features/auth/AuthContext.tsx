import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthResponse, CodeRequiredResponse, LoginInput, LoginResponse, RegisterInput, UserDto } from '@learnarena/shared';
import { api, refreshSession, setAccessToken, setSessionExpiredHandler } from '../../lib/api';

interface AuthState {
  user: UserDto | null;
  /** Ilova ochilganda sessiya tiklanayotgan payt */
  loading: boolean;
  /** Parol to'g'ri bo'lsa sessiya ochiladi (null). Hisob hali tasdiqlanmagan bo'lsa kod so'raladi. */
  login: (input: LoginInput) => Promise<CodeRequiredResponse | null>;
  /** Hisob yaratiladi va kod yuboriladi (hali kirilmaydi) */
  register: (input: RegisterInput) => Promise<CodeRequiredResponse>;
  /** Kod to'g'ri bo'lsa sessiya ochiladi */
  verifyCode: (identifier: string, code: string) => Promise<void>;
  resendCode: (identifier: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserDto | null>(null);
  const [loading, setLoading] = useState(true);
  const qc = useQueryClient();

  /** Sessiya tugadi: kesh ham tozalanadi, aks holda shu tabda kirgan boshqa odam oldingi foydalanuvchi ma'lumotini ko'radi */
  const endSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    qc.clear();
  }, [qc]);

  // Sahifa ochilganda cookie'dagi refresh token bilan sessiyani tiklaymiz
  useEffect(() => {
    let alive = true;
    refreshSession().then((s) => {
      if (!alive) return;
      setUser(s?.user ?? null);
      setLoading(false);
    });
    setSessionExpiredHandler(endSession);
    return () => {
      alive = false;
      setSessionExpiredHandler(null);
    };
  }, [endSession]);

  const apply = (data: AuthResponse) => {
    setAccessToken(data.accessToken);
    setUser(data.user);
  };

  const login = useCallback(async (input: LoginInput) => {
    const { data } = await api.post<LoginResponse>('/auth/login', input);
    if ('accessToken' in data) {
      apply(data);
      return null;
    }
    return data;
  }, []);

  const register = useCallback(
    async (input: RegisterInput) => (await api.post<CodeRequiredResponse>('/auth/register', input)).data,
    [],
  );

  const verifyCode = useCallback(async (identifier: string, code: string) => {
    apply((await api.post<AuthResponse>('/auth/verify', { identifier, code })).data);
  }, []);

  const resendCode = useCallback(async (identifier: string) => {
    await api.post('/auth/resend', { identifier });
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      // Server javob bermasa ham mijoz tomonda chiqamiz
      endSession();
    }
  }, [endSession]);

  const value = useMemo(
    () => ({ user, loading, login, register, verifyCode, resendCode, logout }),
    [user, loading, login, register, verifyCode, resendCode, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth AuthProvider ichida ishlatilishi kerak');
  return ctx;
}
