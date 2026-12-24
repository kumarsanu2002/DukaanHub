import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, Check, CheckCheck, Inbox } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { browserAlertState, enableBrowserAlerts } from '@/lib/browser-alerts';
import { cn, formatDate } from '@/lib/utils';
import type { NotificationPage } from '@/types/api';

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [alertsBusy, setAlertsBusy] = useState(false);
  const alertsOn = browserAlertState() === 'granted';

  const query = useQuery({
    queryKey: ['notifications', unreadOnly, page],
    queryFn: () =>
      api.get<NotificationPage>(
        `/notifications?page=${page}&perPage=20${unreadOnly ? '&unreadOnly=true' : ''}`,
      ),
    refetchInterval: 30_000,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    void queryClient.invalidateQueries({ queryKey: ['notification-unread'] });
  };

  const markOne = useMutation({
    mutationFn: (id: string) => api.post(`/notifications/${id}/read`),
    onSuccess: refresh,
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'Could not mark it read'),
  });

  const markAll = useMutation({
    mutationFn: () => api.post<{ updated: number }>('/notifications/read-all'),
    onSuccess: (result) => {
      refresh();
      toast.success(result.updated === 0 ? 'Nothing to mark' : 'All notifications marked read');
    },
    onError: () => toast.error('Could not mark all as read'),
  });

  const enableAlerts = async () => {
    setAlertsBusy(true);
    try {
      const result = await enableBrowserAlerts();
      if (result.permission === 'granted') {
        toast.success(
          result.push === 'subscribed'
            ? 'Browser alerts are on, even when DukaanHub is closed'
            : 'Browser alerts are on while DukaanHub is open',
        );
      } else if (result.permission === 'denied') {
        toast.error('Notifications are blocked in the browser');
      } else if (result.permission === 'default') {
        toast.error('Browser alerts were not allowed');
      } else {
        toast.error('This browser cannot show notifications');
      }
    } finally {
      setAlertsBusy(false);
    }
  };

  const notifications = query.data?.items ?? [];
  const pagination = query.data?.pagination;

  return (
    <div className="container max-w-3xl py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Notifications</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Your alerts</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {query.data ? `${query.data.unread} unread` : 'Loading your alerts'} · live over the socket
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void enableAlerts()}
            isLoading={alertsBusy}
            disabled={alertsOn}
          >
            <BellRing className="h-4 w-4" aria-hidden="true" />
            {alertsOn ? 'Browser alerts are on' : 'Turn on browser alerts'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => markAll.mutate()}
            isLoading={markAll.isPending}
            disabled={!query.data || query.data.unread === 0}
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            Mark all read
          </Button>
        </div>
      </div>

      <div className="mb-4 flex gap-2" role="group" aria-label="Notification filter">
        {[
          [false, 'All'],
          [true, 'Unread'],
        ].map(([value, label]) => (
          <button
            key={String(value)}
            type="button"
            onClick={() => {
              setUnreadOnly(value as boolean);
              setPage(1);
            }}
            aria-pressed={unreadOnly === value}
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
              unreadOnly === value
                ? 'border-primary bg-primary text-primary-foreground'
                : 'bg-card text-muted-foreground hover:text-foreground',
            )}
          >
            {label as string}
          </button>
        ))}
      </div>

      {query.isError ? (
        <ErrorState message="Your notifications could not be loaded." onRetry={() => void query.refetch()} />
      ) : query.isLoading ? (
        <div className="space-y-2" aria-hidden="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-20 animate-pulse rounded-xl border bg-muted/40" />
          ))}
        </div>
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title={unreadOnly ? 'No unread notifications' : 'No notifications yet'}
          description="Order updates, payment checks and staff news appear here."
          action={
            unreadOnly ? (
              <Button variant="outline" onClick={() => setUnreadOnly(false)}>
                Show all
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-2">
          {notifications.map((notification) => (
            <Card key={notification.id} className={notification.isRead ? undefined : 'border-primary/30'}>
              <CardContent className="flex items-start gap-3 pt-4">
                <span
                  className={cn(
                    'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
                    notification.isRead ? 'bg-muted text-muted-foreground' : 'bg-primary/10 text-primary',
                  )}
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{notification.title}</p>
                    {!notification.isRead ? <Badge variant="default">New</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-sm text-muted-foreground">{notification.body}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                    <span className="text-muted-foreground">{formatDate(notification.createdAt)}</span>
                    {notification.type.startsWith('order.') || notification.type.startsWith('delivery.') ? (
                      <Link to="/orders" className="text-primary hover:underline">
                        Open orders
                      </Link>
                    ) : null}
                    {notification.type.startsWith('staff.') ? (
                      <Link to="/staff/invites" className="text-primary hover:underline">
                        Open staff invites
                      </Link>
                    ) : null}
                    {!notification.isRead ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                        onClick={() => markOne.mutate(notification.id)}
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                        Mark read
                      </button>
                    ) : null}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {pagination && pagination.totalPages > 1 ? (
        <div className="mt-6 flex items-center justify-between border-t pt-4">
          <p className="text-sm text-muted-foreground">
            Page {pagination.page} of {pagination.totalPages}
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={pagination.page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
