import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

/** Bell with the real unread count. The list is read from the API, never cached locally. */
export function NotificationBell({ compact = false }: { compact?: boolean }) {
  const { status } = useAuthStore();
  const query = useQuery({
    queryKey: ['notification-unread'],
    queryFn: () => api.get<{ unread: number }>('/notifications/unread-count'),
    enabled: status === 'authenticated',
    staleTime: 20_000,
  });

  const unread = query.data?.unread ?? 0;

  return (
    <Link
      to="/notifications"
      className="relative inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium hover:bg-muted"
      aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
    >
      <Bell className="h-4 w-4" aria-hidden="true" />
      {compact ? null : <span className="hidden sm:inline">Alerts</span>}
      {unread > 0 ? (
        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-semibold text-destructive-foreground">
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </Link>
  );
}
