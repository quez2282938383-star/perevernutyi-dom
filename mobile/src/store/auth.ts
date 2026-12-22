import { create } from 'zustand';
import { z } from 'zod';
import type { AuthResponse, UserDto } from '@shared/types';
import { api } from '@/api';
import { setSessionLostHandler } from '@/api/client';
import { kvGet, kvSet } from '@/db';
import { forgetPush } from '@/lib/notify';
import { getTokens, loadTokens, saveTokens } from '@/lib/tokens';
import { useCart } from './cart';
import { useTickets } from './tickets';

const userSchema = z.object({
  id: z.number(),
  name: z.string(),
  phone: z.string(),
  role: z.enum(['visitor', 'cashier', 'admin']),
  // У тех, кто вошёл в прежней версии, этого поля в памяти телефона нет.
  avatar: z.string().nullable().default(null),
});

interface AuthState {
  user: UserDto | null;
  /** false, если сервер отозвал сессию: билеты остаются на телефоне, но для покупки нужен вход. */
  hasSession: boolean;
  signIn: (session: AuthResponse) => Promise<void>;
  signOut: () => Promise<void>;
  /** Стирает аккаунт с этого телефона, не обращаясь к серверу. */
  forget: () => Promise<void>;
  /** Сохраняет изменения профиля, полученные от сервера. */
  setUser: (user: UserDto) => Promise<void>;
  hydrate: () => Promise<void>;
}

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  hasSession: false,
  signIn: async ({ user, accessToken, refreshToken }) => {
    if (get().user?.id !== user.id) {
      await useTickets.getState().clear();
      useCart.getState().forgetUploads();
    }
    await saveTokens({ access: accessToken, refresh: refreshToken });
    await kvSet('user', JSON.stringify(user));
    set({ user, hasSession: true });
  },
  signOut: async () => {
    await forgetPush();
    const tokens = getTokens();
    // Без сети выход всё равно выполняется локально.
    if (tokens !== null) await api.logout(tokens.refresh).catch(() => undefined);
    await get().forget();
  },
  forget: async () => {
    await saveTokens(null);
    await kvSet('user', null);
    await useTickets.getState().clear();
    useCart.getState().forgetUploads();
    set({ user: null, hasSession: false });
  },
  setUser: async (user) => {
    await kvSet('user', JSON.stringify(user));
    set({ user });
  },
  hydrate: async () => {
    const tokens = await loadTokens();
    const raw = await kvGet('user');
    const parsed = raw === null ? null : userSchema.safeParse(JSON.parse(raw));
    if (parsed === null || !parsed.success) {
      // После переустановки на iOS в Keychain могут остаться старые токены.
      if (tokens !== null) await saveTokens(null);
      return;
    }
    set({ user: parsed.data, hasSession: tokens !== null });
  },
}));

setSessionLostHandler(() => useAuth.setState({ hasSession: false }));
