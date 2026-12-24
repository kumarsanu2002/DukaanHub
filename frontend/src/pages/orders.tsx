import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Package, ShoppingBag } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { api } from '@/lib/api';
import { orderStatusLabel, orderStatusVariant, paymentStatusLabel, paymentStatusVariant } from '@/lib/orders';
import { cn, formatDate, formatMoney } from '@/lib/utils';
import type { OrderPage, OrderStatus } from '@/types/api';

const filters: Array<{ value: '' | OrderStatus; label: string }> = [
  { value: '', label: 'All' },
  { value: 'PENDING', label: 'New' },
  { value: 'ACCEPTED', label: 'Accepted' },
  { value: 'PREPARING', label: 'Preparing' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export function OrdersPage() {
  const [status, setStatus] = useState<'' | OrderStatus>('');
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['orders', status, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), perPage: '10' });
      if (status) params.set('status', status);
      return api.get<OrderPage>(`/orders?${params.toString()}`);
    },
  });

  const orders = query.data?.items ?? [];
  const pagination = query.data?.pagination;

  return (
    <div className="container py-10">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">Orders</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Your orders</h1>
        <p className="mt-1 text-sm text-muted-foreground">Track each order and send your UPI payment proof.</p>
      </div>

      <div className="mb-5 flex gap-2 overflow-x-auto pb-1" aria-label="Order status">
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
              'shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
              status === filter.value
                ? 'border-primary bg-primary text-primary-foreground'
                : 'bg-card text-muted-foreground hover:text-foreground',
            )}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {query.isError ? (
        <ErrorState message="Your orders could not be loaded." onRetry={() => void query.refetch()} />
      ) : query.isLoading ? (
        <div className="space-y-3" aria-hidden="true">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-24 animate-pulse rounded-xl border bg-muted/40" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title={status ? 'No orders with this status' : 'You have no orders yet'}
          description={status ? 'Try another status filter.' : 'Find a local shop and place your first order.'}
          action={
            <Button asChild>
              <Link to="/marketplace">Find a shop</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <Card key={order.id}>
              <CardContent className="flex flex-col gap-4 pt-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                    {order.items[0]?.imageUrl ? (
                      <img src={order.items[0].imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <Package className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    )}
                  </span>
                  <div>
                    <p className="font-medium">{order.orderNumber}</p>
                    <p className="text-xs text-muted-foreground">
                      {order.shop.name} · {formatDate(order.placedAt)} · {order.items.length} item
                      {order.items.length === 1 ? '' : 's'}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <Badge variant={orderStatusVariant[order.status]}>{orderStatusLabel[order.status]}</Badge>
                      <Badge variant={paymentStatusVariant[order.paymentStatus]}>
                        {paymentStatusLabel[order.paymentStatus]}
                      </Badge>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <p className="font-semibold">{formatMoney(order.total)}</p>
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/orders/${order.id}`}>View order</Link>
                  </Button>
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
