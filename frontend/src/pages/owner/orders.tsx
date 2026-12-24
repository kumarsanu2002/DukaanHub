import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ShoppingBag } from 'lucide-react';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { api } from '@/lib/api';
import { orderStatusLabel, orderStatusVariant, paymentStatusLabel, paymentStatusVariant } from '@/lib/orders';
import { cn, formatDate, formatMoney } from '@/lib/utils';
import type { OrderPage, OrderStatus, PaymentStatus } from '@/types/api';

const statusFilters: Array<{ value: '' | OrderStatus; label: string }> = [
  { value: '', label: 'All orders' },
  { value: 'PENDING', label: 'New' },
  { value: 'ACCEPTED', label: 'Accepted' },
  { value: 'PREPARING', label: 'Preparing' },
  { value: 'READY_FOR_PICKUP', label: 'Ready' },
  { value: 'OUT_FOR_DELIVERY', label: 'On the way' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

const paymentFilters: Array<{ value: '' | PaymentStatus; label: string }> = [
  { value: '', label: 'Any payment' },
  { value: 'UNPAID', label: 'Not paid' },
  { value: 'VERIFICATION_PENDING', label: 'To check' },
  { value: 'PAID', label: 'Paid' },
  { value: 'REJECTED', label: 'Payment rejected' },
];

export function OwnerOrdersPage() {
  const [status, setStatus] = useState<'' | OrderStatus>('');
  const [paymentStatus, setPaymentStatus] = useState<'' | PaymentStatus>('');
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['owner-orders', status, paymentStatus, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), perPage: '10' });
      if (status) params.set('status', status);
      if (paymentStatus) params.set('paymentStatus', paymentStatus);
      return api.get<OrderPage>(`/owner/orders?${params.toString()}`);
    },
  });

  const orders = query.data?.items ?? [];
  const pagination = query.data?.pagination;
  const toCheck = orders.filter((order) => order.paymentStatus === 'VERIFICATION_PENDING').length;

  return (
    <>
      <PageHeading
        eyebrow="Orders"
        title="Shop orders"
        description="Accept orders, update their progress and check the UPI payments your customers send."
      />

      <Card>
        <CardContent className="pt-5">
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Order status filter">
              {statusFilters.map((filter) => (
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
            <select
              value={paymentStatus}
              onChange={(event) => {
                setPaymentStatus(event.target.value as '' | PaymentStatus);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-card px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Filter by payment status"
            >
              {paymentFilters.map((filter) => (
                <option key={filter.value || 'any'} value={filter.value}>
                  {filter.label}
                </option>
              ))}
            </select>
          </div>

          {toCheck > 0 ? (
            <p className="mb-4 rounded-lg border border-warning/30 bg-warning/[0.06] p-3 text-xs">
              {toCheck} payment{toCheck === 1 ? ' is' : 's are'} waiting for your check on this page.
            </p>
          ) : null}

          {query.isError ? (
            <ErrorState message="Your orders could not be loaded." onRetry={() => void query.refetch()} />
          ) : query.isLoading ? (
            <div className="space-y-3" aria-hidden="true">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="h-20 animate-pulse rounded-lg bg-muted/60" />
              ))}
            </div>
          ) : orders.length === 0 ? (
            <EmptyState
              icon={ShoppingBag}
              title="No orders here"
              description="New orders from your storefront appear in this list."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="pb-2 font-medium">Order</th>
                    <th className="pb-2 font-medium">Customer</th>
                    <th className="pb-2 font-medium">Total</th>
                    <th className="pb-2 font-medium">Payment</th>
                    <th className="pb-2 font-medium">Status</th>
                    <th className="pb-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {orders.map((order) => (
                    <tr key={order.id}>
                      <td className="py-3">
                        <p className="font-medium">{order.orderNumber}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(order.placedAt)} · {order.items.length} item
                          {order.items.length === 1 ? '' : 's'}
                        </p>
                      </td>
                      <td className="py-3">
                        <p>{order.customer.fullName}</p>
                        <p className="text-xs text-muted-foreground">{order.customer.phone ?? order.customer.email}</p>
                      </td>
                      <td className="py-3 font-medium">{formatMoney(order.total)}</td>
                      <td className="py-3">
                        <Badge variant={paymentStatusVariant[order.paymentStatus]}>
                          {paymentStatusLabel[order.paymentStatus]}
                        </Badge>
                      </td>
                      <td className="py-3">
                        <Badge variant={orderStatusVariant[order.status]}>{orderStatusLabel[order.status]}</Badge>
                      </td>
                      <td className="py-3 text-right">
                        <Button asChild size="sm" variant={order.status === 'PENDING' ? 'default' : 'outline'}>
                          <Link to={`/dashboard/orders/${order.id}`}>
                            {order.status === 'PENDING' ? 'Review order' : 'Open'}
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
