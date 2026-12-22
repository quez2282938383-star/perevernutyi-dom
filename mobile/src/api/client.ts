import axios, { AxiosError, type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';
import Constants from 'expo-constants';
import { z } from 'zod';
import type { AuthResponse, Localized } from '@shared/types';
import { getTokens, saveTokens } from '@/lib/tokens';

const API_PORT = 4000;

/** Адрес сервера: из .env либо IP компьютера, с которого запущен Expo. */
function resolveBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${host}:${API_PORT}/api/v1`;
}

export const API_URL = resolveBaseUrl();

/** Без этого заголовка бесплатный ngrok может вернуть свою страницу-предупреждение вместо ответа сервера. */
export const COMMON_HEADERS = { 'ngrok-skip-browser-warning': 'true' };

export class ApiFailure extends Error {
  constructor(
    readonly code: string,
    readonly localized: Localized | null,
    readonly details: Record<string, string> = {},
  ) {
    super(code);
  }
  get isNetwork(): boolean {
    return this.code === 'NETWORK';
  }
}

const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.object({ ru: z.string(), kk: z.string() }),
    details: z.record(z.string(), z.string()).optional(),
  }),
});

export function toFailure(error: unknown): ApiFailure {
  if (error instanceof ApiFailure) return error;
  if (error instanceof AxiosError) {
    if (error.response === undefined) return new ApiFailure('NETWORK', null);
    const parsed = errorSchema.safeParse(error.response.data);
    if (parsed.success) {
      const { code, message, details } = parsed.data.error;
      return new ApiFailure(code, message, details);
    }
    // Прокси или роутер ответил вместо сервера.
    if (error.response.status >= 502) return new ApiFailure('NETWORK', null);
  }
  return new ApiFailure('UNKNOWN', null);
}

const http = axios.create({ baseURL: API_URL, timeout: 15_000, headers: COMMON_HEADERS });

http.interceptors.request.use((config) => {
  const tokens = getTokens();
  if (tokens !== null) config.headers.set('Authorization', `Bearer ${tokens.access}`);
  return config;
});

let onSessionLost: () => void = () => undefined;
export function setSessionLostHandler(handler: () => void): void {
  onSessionLost = handler;
}

/** Одновременные запросы ждут одно общее обновление токена. */
let refreshing: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  const tokens = getTokens();
  if (tokens === null) return false;
  try {
    const { data } = await axios.post<AuthResponse>(
      `${API_URL}/auth/refresh`,
      { refreshToken: tokens.refresh },
      { timeout: 15_000, headers: COMMON_HEADERS },
    );
    await saveTokens({ access: data.accessToken, refresh: data.refreshToken });
    return true;
  } catch (error) {
    const failure = toFailure(error);
    if (failure.code !== 'UNAUTHORIZED') throw failure;
    await saveTokens(null);
    onSessionLost();
    return false;
  }
}

const retried = new WeakSet<InternalAxiosRequestConfig>();

http.interceptors.response.use(undefined, async (error: unknown) => {
  if (error instanceof AxiosError && error.response?.status === 401 && error.config && getTokens() !== null) {
    const { config } = error;
    if (!retried.has(config) && !(config.url ?? '').startsWith('/auth/')) {
      refreshing ??= refreshSession().finally(() => {
        refreshing = null;
      });
      if (await refreshing) {
        retried.add(config);
        return http.request(config);
      }
    }
  }
  throw toFailure(error);
});

export async function request<T>(config: AxiosRequestConfig): Promise<T> {
  try {
    return (await http.request<T>(config)).data;
  } catch (error) {
    throw toFailure(error);
  }
}
