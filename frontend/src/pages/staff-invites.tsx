import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, MailQuestion, Store, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import type { StaffInvite } from '@/types/api';

const roleLabel: Record<string, string> = {
  MANAGER: 'Manager',
  ORDER_MANAGER: 'Order manager',
  DELIVERY: 'Delivery rider',
};

export function StaffInvitesPage() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['staff-invites'],
    queryFn: () => api.get<StaffInvite[]>('/staff/invites'),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['staff-invites'] });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    void queryClient.invalidateQueries({ queryKey: ['notification-unread'] });
    void queryClient.invalidateQueries({ queryKey: ['user'] });
  };

  const fail = (error: unknown) =>
    toast.error(error instanceof ApiError ? error.message : 'The invite could not be updated');

  const accept = useMutation({
    mutationFn: (id: string) => api.post(`/staff/invites/${id}/accept`),
    onSuccess: () => {
      refresh();
      toast.success('You joined the shop. Sign in again if the staff area is not visible.');
    },
    onError: fail,
  });

  const decline = useMutation({
    mutationFn: (id: string) => api.post(`/staff/invites/${id}/decline`),
    onSuccess: () => {
      refresh();
      toast.success('Invite declined');
    },
    onError: fail,
  });

  const invites = query.data ?? [];

  return (
    <div className="container max-w-3xl py-10">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">Staff</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Staff invites</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Accept an invite to see the shop orders or deliveries your role allows.
        </p>
      </div>

      {query.isError ? (
        <ErrorState message="Your invites could not be loaded." onRetry={() => void query.refetch()} />
      ) : query.isLoading ? (
        <div className="h-28 animate-pulse rounded-xl border bg-muted/40" aria-hidden="true" />
      ) : invites.length === 0 ? (
        <EmptyState
          icon={MailQuestion}
          title="No open invites"
          description="When a shop owner invites you, it appears here."
          action={
            <Button asChild variant="outline">
              <Link to="/marketplace">Browse shops</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {invites.map((invite) => (
            <Card key={invite.id}>
              <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                    {invite.shop.logoUrl ? (
                      <img src={invite.shop.logoUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <Store className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    )}
                  </span>
                  <div>
                    <p className="font-medium">{invite.shop.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {invite.shop.city ?? 'Local shop'} · invited {formatDate(invite.invitedAt)}
                    </p>
                    <Badge variant="outline" className="mt-1.5">
                      {roleLabel[invite.role] ?? invite.role}
                    </Badge>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    isLoading={accept.isPending}
                    onClick={() => accept.mutate(invite.id)}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    isLoading={decline.isPending}
                    onClick={() => decline.mutate(invite.id)}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Decline
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
