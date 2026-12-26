import type { AuthSession, PublicUser } from '@/types/api';

const BASE_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api/v1';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type Envelope<T> = { success: true; data: T; meta?: Record<string, unknown> } | {
  success: false;
  error: { code: string; message: string; details?: unknown };
};

let accessToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export const tokenStore = {
  get: () => accessToken,
  set: (token: string | null) => {
    accessToken = token;
  },
};

export function onUnauthorized(handler: () => void) {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null;
  };
}

async function parseResponse(response: Response) {
  if (response.status === 204) return undefined;
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

type SuccessEnvelope<T> = { success: true; data: T; meta?: Record<string, unknown> };

async function rawRequest<T>(path: string, init: RequestInit): Promise<SuccessEnvelope<T>> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  const body = (await parseResponse(response)) as Envelope<T> | undefined;

  if (!response.ok || !body || body.success === false) {
    const error = body && body.success === false ? body.error : undefined;
    throw new ApiError(
      response.status,
      error?.code ?? 'REQUEST_FAILED',
      error?.message ?? 'The request could not be completed',
      error?.details,
    );
  }

  return body as SuccessEnvelope<T>;
}

/** Refreshes the session using the httpOnly refresh cookie. */
export async function refreshSession(): Promise<AuthSession> {
  const { data: session } = await rawRequest<AuthSession>('/auth/refresh', { method: 'POST' });
  tokenStore.set(session.accessToken);
  return session;
}

async function requestFull<T>(
  path: string,
  init: RequestInit = {},
  allowRetry = true,
): Promise<SuccessEnvelope<T>> {
  try {
    return await rawRequest<T>(path, init);
  } catch (error) {
    const isAuthCall = path.startsWith('/auth/');
    if (error instanceof ApiError && error.status === 401 && allowRetry && !isAuthCall) {
      try {
        await refreshSession();
        return await requestFull<T>(path, init, false);
      } catch {
        tokenStore.set(null);
        unauthorizedHandler?.();
        throw error;
      }
    }
    throw error;
  }
}

async function request<T>(path: string, init: RequestInit = {}, allowRetry = true): Promise<T> {
  return (await requestFull<T>(path, init, allowRetry)).data;
}

export type PageResult<T> = {
  items: T[];
  meta: { page: number; perPage: number; total: number; totalPages: number };
};

export const api = {
  get: <T>(path: string) => request<T>(path),
  getPage: async <T>(path: string): Promise<PageResult<T>> => {
    const envelope = await requestFull<T[]>(path);
    const meta = envelope.meta as PageResult<T>['meta'] | undefined;
    return {
      items: envelope.data,
      meta: meta ?? { page: 1, perPage: envelope.data.length, total: envelope.data.length, totalPages: 1 },
    };
  },
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }),
  upload: <T>(path: string, formData: FormData) => request<T>(path, { method: 'POST', body: formData }),
  patch: <T>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) => request<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};

export const authApi = {
  forgotPassword: (email: string) => request<{ sent: boolean }>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
  resetPassword: (token: string, password: string) => request<{ reset: boolean }>('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) }),
  sendVerification: () => request<{ sent: boolean; alreadyVerified: boolean }>('/auth/verify-email/send', { method: 'POST' }),
  login: async (body: { email: string; password: string }) => {
    const session = await request<AuthSession>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    tokenStore.set(session.accessToken);
    return session;
  },
  register: async (body: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    accountType: 'CUSTOMER' | 'SHOP_OWNER';
  }) => {
    const session = await request<AuthSession>('/auth/register', { method: 'POST', body: JSON.stringify(body) });
    tokenStore.set(session.accessToken);
    return session;
  },
  logout: async () => {
    try {
      await request<undefined>('/auth/logout', { method: 'POST' }, false);
    } finally {
      tokenStore.set(null);
    }
  },
  me: () => request<PublicUser>('/auth/me'),
  updateProfile: (body: { fullName?: string; phone?: string | null }) =>
    request<PublicUser>('/auth/me', { method: 'PATCH', body: JSON.stringify(body) }),
};
