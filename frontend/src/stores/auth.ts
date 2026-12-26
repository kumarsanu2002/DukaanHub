import { create } from 'zustand';
import { authApi, onUnauthorized, refreshSession, tokenStore } from '@/lib/api';
import type { PublicUser } from '@/types/api';

type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'anonymous';

type AuthState = {
  user: PublicUser | null;
  status: AuthStatus;
  initialize: () => Promise<void>;
  login: (input: { email: string; password: string }) => Promise<PublicUser>;
  register: (input: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    accountType: 'CUSTOMER' | 'SHOP_OWNER';
  }) => Promise<PublicUser>;
  logout: () => Promise<void>;
  setUser: (user: PublicUser) => void;
};

let initialized = false;

export const useAuthStore = create<AuthState>()((set, get) => ({
  user: null,
  status: 'idle',

  initialize: async () => {
    if (initialized) return;
    initialized = true;
    set({ status: 'loading' });

    onUnauthorized(() => set({ user: null, status: 'anonymous' }));

    // The access token lives in memory only, so boot restores it with the
    // httpOnly refresh cookie.
    if (!tokenStore.get()) {
      try {
        const session = await refreshSession();
        set({ user: session.user, status: 'authenticated' });
        return;
      } catch {
        set({ user: null, status: 'anonymous' });
        return;
      }
    }

    try {
      const user = await authApi.me();
      set({ user, status: 'authenticated' });
    } catch {
      set({ user: null, status: 'anonymous' });
    }
  },

  login: async (input) => {
    const session = await authApi.login(input);
    set({ user: session.user, status: 'authenticated' });
    return session.user;
  },

  register: async (input) => {
    const session = await authApi.register(input);
    set({ user: session.user, status: 'authenticated' });
    return session.user;
  },

  logout: async () => {
    await authApi.logout();
    set({ user: null, status: 'anonymous' });
  },

  setUser: (user) => {
    if (get().status === 'authenticated') set({ user });
  },
}));

export function hasRole(roles: string[] | undefined, allowed: string[]) {
  if (!roles) return false;
  return roles.some((role) => allowed.includes(role));
}
