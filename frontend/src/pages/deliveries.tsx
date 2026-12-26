import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bike, MapPin, PackageCheck, Phone, Truck, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { cn, formatDate, formatMoney } from '@/lib/utils';
import type { DeliveryPage, DeliveryRow, DeliveryStatus, StaffMember } from '@/types/api';

const filters: Array<{ value: '' | DeliveryStatus; label: string }> = [
  { value: '', label: 'All' },
  { value: 'PENDING', label: 'To assign' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'OUT_FOR_DELIVERY', label: 'On the way' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'FAILED', label: 'Failed' },
];

const statusLabel: Record<DeliveryStatus, string> = {
  PENDING: 'To assign',
  ASSIGNED: 'Assigned',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  FAILED: 'Failed',
};

const statusVariant: Record<DeliveryStatus, 'warning' | 'default' | 'success' | 'destructive'> = {
  PENDING: 'warning',
  ASSIGNED: 'default',
  OUT_FOR_DELIVERY: 'default',
  DELIVERED: 'success',
  FAILED: 'destructive',
};

export function DeliveriesPage({ staffMode = false }: { staffMode?: boolean }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<'' | DeliveryStatus>('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Record<string, string>>({});

  const query = useQuery({
    queryKey: ['deliveries', status, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), perPage: '10' });
      if (status) params.set('status', status);
      return api.get<DeliveryPage>(`/owner/deliveries?${params.toString()}`);
    },
  });

  const staffQuery = useQuery({
    queryKey: ['owner-staff'],
    queryFn: () => api.get<{ items: StaffMember[] }>('/owner/staff'),
    enabled: !staffMode,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['deliveries'] });
    void queryClient.invalidateQueries({ queryKey: ['owner-orders'] });
    void queryClient.invalidateQueries({ queryKey: ['order'] });
  };

  const fail = (error: unknown) =>
    toast.error(error instanceof ApiError ? error.message : 'The delivery could not be updated');

  const assign = useMutation({
    mutationFn: ({ deliveryId, staffId }: { deliveryId: string; staffId: string }) =>
      api.patch<DeliveryRow>(`/owner/deliveries/${deliveryId}/assign`, { staffId }),
    onSuccess: () => {
      refresh();
      toast.success('Delivery assigned');
    },
    onError: fail,
  });

  const setState = useMutation({
    mutationFn: ({ deliveryId, next }: { deliveryId: string; next: DeliveryStatus }) =>
      api.patch<DeliveryRow>(`/owner/deliveries/${deliveryId}`, {
        status: next,
        ...(next === 'FAILED' ? { trackingNote: 'Delivery attempt failed' } : {}),
      }),
    onSuccess: (_data, variables) => {
      refresh();
      toast.success(`Delivery marked ${statusLabel[variables.next].toLowerCase()}`);
    },
    onError: fail,
  });

  const rows = query.data?.items ?? [];
  const pagination = query.data?.pagination;
  const activeStaff = (staffQuery.data?.items ?? []).filter((member) => member.status === 'ACTIVE');

  return (
    <>
      <PageHeading
        eyebrow={staffMode ? 'Staff' : 'Delivery'}
        title={staffMode ? 'My deliveries' : 'Deliveries'}
        description={
          staffMode
            ? 'The deliveries assigned to you. Update the state as you go.'
            : 'Assign delivery orders to your staff or a rider, then follow each step.'
        }
      />

      <Card>
        <CardContent className="pt-5">
          <div className="mb-4 flex gap-2 overflow-x-auto pb-1" aria-label="Delivery status filter">
            {filters.map((filter) => (
              <button
                key={filter.value || 'all'}
                type="button"
                onClick={() => {
                  setStatus(filter.value);
                  setPage(1);
                }}
                aria-pressed={status === filter.value}
                className={cn(
                  'shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                  status === filter.value
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {filter.label}
              </button>
            ))}
          </div>

          {query.isError ? (
            <ErrorState message="Deliveries could not be loaded." onRetry={() => void query.refetch()} />
          ) : query.isLoading ? (
            <div className="space-y-3" aria-hidden="true">
              {Array.from({ length: 3 }).map((_, index) => (
                <div key={index} className="h-28 animate-pulse rounded-lg bg-muted/60" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="No deliveries here"
              description={
                staffMode
                  ? 'Deliveries assigned to you appear here. Check again later.'
                  : 'Delivery orders from your storefront appear here.'
              }
            />
          ) : (
            <div className="space-y-3">
              {rows.map((delivery) => {
                const closed = delivery.status === 'DELIVERED' || delivery.status === 'FAILED';
                const address = delivery.order.deliveryAddress;
                return (
                  <div key={delivery.id} className="rounded-xl border p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <Link
                          to={staffMode ? `/staff/deliveries` : `/dashboard/orders/${delivery.orderId}`}
                          className="font-medium hover:underline"
                        >
                          {delivery.order.orderNumber}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(delivery.createdAt)} · {delivery.order.itemSummary || 'Order items'}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <Badge variant={statusVariant[delivery.status]}>{statusLabel[delivery.status]}</Badge>
                          {delivery.assigneeName ? (
                            <Badge variant="outline" className="gap-1">
                              <Bike className="h-3 w-3" aria-hidden="true" />
                              {delivery.assigneeName}
                            </Badge>
                          ) : null}
                          <Badge variant="secondary">{formatMoney(delivery.order.total)}</Badge>
                        </div>
                      </div>

                      <div className="text-right text-xs text-muted-foreground">
                        <p className="font-medium text-foreground">{delivery.order.customer.fullName}</p>
                        {delivery.order.customer.phone ? (
                          <a
                            href={`tel:${delivery.order.customer.phone}`}
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            <Phone className="h-3 w-3" aria-hidden="true" />
                            {delivery.order.customer.phone}
                          </a>
                        ) : null}
                      </div>
                    </div>

                    {address ? (
                      <p className="mt-3 flex items-start gap-1.5 text-sm text-muted-foreground">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {address.line1}
                          {address.line2 ? `, ${address.line2}` : ''} · {address.city}, {address.state}{' '}
                          {address.postalCode}
                        </span>
                      </p>
                    ) : null}

                    {delivery.trackingNote ? (
                      <p className="mt-2 text-xs text-muted-foreground">Note: {delivery.trackingNote}</p>
                    ) : null}

                    {!closed ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {!staffMode && !delivery.assigneeStaffId ? (
                          <>
                            <select
                              value={selected[delivery.id] ?? ''}
                              onChange={(event) =>
                                setSelected((current) => ({ ...current, [delivery.id]: event.target.value }))
                              }
                              className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm"
                              aria-label={`Assign ${delivery.order.orderNumber}`}
                            >
                              <option value="">Choose staff</option>
                              {activeStaff.map((member) => (
                                <option key={member.id} value={member.id}>
                                  {member.user.fullName} · {member.role.toLowerCase().replace('_', ' ')}
                                </option>
                              ))}
                            </select>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={!selected[delivery.id]}
                              isLoading={assign.isPending}
                              onClick={() =>
                                assign.mutate({ deliveryId: delivery.id, staffId: selected[delivery.id] ?? '' })
                              }
                            >
                              Assign
                            </Button>
                          </>
                        ) : null}

                        {(delivery.status === 'ASSIGNED' || delivery.status === 'PENDING') && delivery.assigneeName ? (
                          <Button
                            size="sm"
                            isLoading={setState.isPending}
                            onClick={() => setState.mutate({ deliveryId: delivery.id, next: 'OUT_FOR_DELIVERY' })}
                          >
                            <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                            Start delivery
                          </Button>
                        ) : null}

                        {delivery.status === 'OUT_FOR_DELIVERY' ? (
                          <>
                            <Button
                              size="sm"
                              isLoading={setState.isPending}
                              disabled={delivery.order.status !== 'OUT_FOR_DELIVERY'}
                              title={
                                delivery.order.status !== 'OUT_FOR_DELIVERY'
                                  ? 'Move the order to out for delivery first'
                                  : undefined
                              }
                              onClick={() => setState.mutate({ deliveryId: delivery.id, next: 'DELIVERED' })}
                            >
                              <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              Mark delivered
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive hover:bg-destructive/10"
                              isLoading={setState.isPending}
                              onClick={() => setState.mutate({ deliveryId: delivery.id, next: 'FAILED' })}
                            >
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              Failed
                            </Button>
                          </>
                        ) : null}
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-muted-foreground">
                        {delivery.status === 'DELIVERED'
                          ? `Delivered ${formatDate(delivery.deliveredAt)}`
                          : 'This delivery is closed.'}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {pagination && pagination.totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-between border-t pt-4">
              <p className="text-xs text-muted-foreground">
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
        </CardContent>
      </Card>
    </>
  );
}
