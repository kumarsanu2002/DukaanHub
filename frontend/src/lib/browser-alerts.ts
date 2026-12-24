import { api } from '@/lib/api';
import type { NotificationItem } from '@/types/api';

export type BrowserAlertState = 'unsupported' | NotificationPermission;

export type EnableAlertsResult = {
  permission: BrowserAlertState;
  /** `subscribed`: server push is on for this browser. `not-configured`: server has no VAPID keys. */
  push: 'subscribed' | 'not-configured' | 'failed';
};

/** Current browser permission for system notifications. */
export function browserAlertState(): BrowserAlertState {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalised = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(normalised);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

/** The active service worker, or null in development where the worker is off. */
function serviceWorkerReady(timeoutMs = 1500): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return Promise.resolve(null);
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), timeoutMs)),
  ]).catch(() => null);
}

/**
 * Saves this browser for background web push when the server has VAPID keys.
 * Failures are silent: the open-tab alert still works with permission alone.
 */
export async function subscribeToPush(): Promise<EnableAlertsResult['push']> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'failed';
  try {
    const config = await api.get<{ enabled: boolean; publicKey: string | null }>('/push/public-key');
    if (!config.enabled || !config.publicKey) return 'not-configured';
    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(config.publicKey),
      }));
    await api.post('/push/subscriptions', subscription.toJSON());
    return 'subscribed';
  } catch {
    return 'failed';
  }
}

/**
 * Asks the browser for notification permission, then registers push when it is
 * available. Call it from a button click so the browser accepts the prompt.
 */
export async function enableBrowserAlerts(): Promise<EnableAlertsResult> {
  if (browserAlertState() === 'unsupported') return { permission: 'unsupported', push: 'failed' };
  const permission =
    Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') return { permission, push: 'failed' };
  return { permission: 'granted', push: await subscribeToPush() };
}

/**
 * Shows a system notification for a new order. Uses the service worker when it
 * is active (needed on mobile) and falls back to the page Notification API in
 * development. The tag matches the push handler so the socket and push copies
 * of one order replace each other instead of showing twice.
 */
export async function showOrderBrowserNotification(notification: NotificationItem) {
  if (browserAlertState() !== 'granted') return;

  const data = (notification.data ?? null) as { orderId?: unknown } | null;
  const orderId = typeof data?.orderId === 'string' ? data.orderId : null;
  const url = orderId ? `/dashboard/orders/${orderId}` : '/dashboard/orders';
  const title = notification.title || 'New order';
  const options: NotificationOptions = {
    body: notification.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: orderId ? `order-${orderId}` : `order-${notification.id}`,
    data: { url },
  };

  try {
    const registration = await serviceWorkerReady();
    if (registration) {
      await registration.showNotification(title, options);
      return;
    }
    const fallback = new Notification(title, options);
    fallback.onclick = () => {
      window.focus();
      window.location.assign(url);
      fallback.close();
    };
  } catch {
    // The OS can block notifications. The toast and chime still work.
  }
}
