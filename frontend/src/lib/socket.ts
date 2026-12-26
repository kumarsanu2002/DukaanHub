import type { Socket } from 'socket.io-client';
import type { NotificationItem } from '@/types/api';

let socket: Socket | null = null;
// Each connect or disconnect bumps the generation. A slow import that finishes
// after a later disconnect is dropped, so no stale socket stays open.
let generation = 0;

// The API can live on another origin (for example a Netlify frontend with the
// API on a VM). When VITE_API_URL is absolute, connect the socket to its origin.
function socketOrigin(): string | undefined {
  const apiUrl = import.meta.env.VITE_API_URL as string | undefined;
  return apiUrl && /^https?:\/\//.test(apiUrl) ? new URL(apiUrl).origin : undefined;
}

/**
 * One socket per signed-in session. The access token is sent in the handshake
 * and the API reloads the account before it joins any room. The client library
 * loads on demand so guests do not download it.
 */
export async function connectRealtime(token: string): Promise<Socket | null> {
  disconnectRealtime();
  const mine = ++generation;
  const { io } = await import('socket.io-client');
  if (mine !== generation) return null;

  const next = io(socketOrigin(), {
    path: '/socket.io',
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnectionDelay: 1000,
    reconnectionDelayMax: 8000,
  });
  socket = next;
  return next;
}

export function disconnectRealtime() {
  generation += 1;
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
}

export function getSocket() {
  return socket;
}

export type RealtimeEvents = {
  onNotification?: (notification: NotificationItem) => void;
  onChange?: (payload: { orderId?: string; deliveryId?: string }) => void;
};

export function bindRealtime(socketInstance: Socket, events: RealtimeEvents) {
  const onNotification = (payload: NotificationItem) => events.onNotification?.(payload);
  const onChange = (payload: { orderId?: string; deliveryId?: string }) => events.onChange?.(payload);

  socketInstance.on('notification', onNotification);
  socketInstance.on('order:update', onChange);
  socketInstance.on('delivery:update', onChange);

  return () => {
    socketInstance.off('notification', onNotification);
    socketInstance.off('order:update', onChange);
    socketInstance.off('delivery:update', onChange);
  };
}
