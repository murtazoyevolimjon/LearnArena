import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ApiErrorBody, AuthResponse } from '@learnarena/shared';

const baseURL = import.meta.env.VITE_API_URL ?? '/api/v1';

// Access token faqat xotirada (XSS bilan localStorage'dan o'g'irlanmasligi uchun).
// Sahifa yangilanganda refresh cookie orqali qayta olinadi.
let accessToken: string | null = null;
export const setAccessToken = (t: string | null) => {
  accessToken = t;
};

let onSessionExpired: (() => void) | null = null;
export const setSessionExpiredHandler = (fn: (() => void) | null) => {
  onSessionExpired = fn;
};

export const api = axios.create({ baseURL, withCredentials: true });

api.interceptors.request.use((cfg) => {
  if (accessToken) cfg.headers.Authorization = `Bearer ${accessToken}`;
  return cfg;
});

/**
 * Refresh "single-flight": bir vaqtda ko'plab so'rov 401 olsa ham, serverga bitta refresh ketadi.
 * (Refresh token aylantiriladi, parallel so'rovlar sessiyani buzib qo'ymasligi kerak.)
 */
let refreshing: Promise<AuthResponse | null> | null = null;
export function refreshSession(): Promise<AuthResponse | null> {
  refreshing ??= axios
    .post<AuthResponse>(`${baseURL}/auth/refresh`, null, { withCredentials: true })
    .then((r) => {
      setAccessToken(r.data.accessToken);
      return r.data;
    })
    .catch(() => {
      setAccessToken(null);
      return null;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError<ApiErrorBody>) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    const code = error.response?.data?.error?.code;
    if (error.response?.status === 401 && code === 'TOKEN_EXPIRED' && original && !original._retry) {
      original._retry = true;
      const session = await refreshSession();
      if (session) return api(original);
      onSessionExpired?.();
    }
    return Promise.reject(error);
  },
);

/** Server xatosining kodini qaytaradi (tarmoq xatosi bo'lsa 'NETWORK'). */
export function errorCode(err: unknown): string {
  if (axios.isAxiosError<ApiErrorBody>(err)) {
    if (!err.response) return 'NETWORK';
    return err.response.data?.error?.code ?? 'UNKNOWN';
  }
  return 'UNKNOWN';
}

/** Server yuborgan maydon xatolari (409 da { field }, 400 da { field: [msg] }). */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!axios.isAxiosError<ApiErrorBody>(err)) return {};
  const d = err.response?.data?.error?.details as Record<string, unknown> | undefined;
  if (!d) return {};
  if (typeof d.field === 'string') return { [d.field]: err.response!.data.error.message };
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(d)) if (Array.isArray(v) && typeof v[0] === 'string') out[k] = v[0];
  return out;
}
