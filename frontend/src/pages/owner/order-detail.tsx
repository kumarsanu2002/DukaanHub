import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, CheckCircle2, ExternalLink, Package, ShieldCheck, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { ownerNextStatuses, orderStatusLabel, orderStatusVariant, paymentStatusLabel, paymentStatusVariant } from '@/lib/orders';
import { formatDate, formatMoney } from '@/lib/utils';
import type { Order, OrderStatus } from '@/types/api';

const actionLabel: Record<string, string> = {
  ACCEPTED: 'Accept order',
  REJECTED: 'Reject order',
  PREPARING: 'Start preparing',
  READY_FOR_PICKUP: 'Ready for pickup',
  OUT_FOR_DELIVERY: 'Send for delivery',
  DELIVERED: 'Mark delivered',
  CANCELLED: 'Cancel order',
};

export function OwnerOrderDetailPage() {
  const { orderId = '' } = useParams();
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [confirmStatus, setConfirmStatus] = useState<OrderStatus | null>(null);
  const [paymentReason, setPaymentReason] = useState('');
  const [rejectPaymentOpen, setRejectPaymentOpen] = useState(false);

  const query = useQuery({
    queryKey: ['owner-order', orderId],
    queryFn: () => api.get<Order>(`/owner/orders/${orderId}`),
    enabled: Boolean(orderId),
    refetchInterval: 20_000,
  });

  const onOrder = (order: Order) => {
    queryClient.setQueryData(['owner-order', orderId], order);
    void queryClient.invalidateQueries({ queryKey: ['owner-orders'] });
  };

  const fail = (error: unknown) =>
    toast.error(error instanceof ApiError ? error.message : 'The order could not be updated');

  const updateStatus = useMutation({
    mutationFn: (status: OrderStatus) =>
      api.patch<Order>(`/owner/orders/${orderId}/status`, {
        status,
        note: note || null,
        ...(status === 'REJECTED' || status === 'CANCELLED' ? { reason: rejectReason || note || null } : {}),
      }),
    onSuccess: (order) => {
      onOrder(order);
      setNote('');
      setRejectReason('');
      setConfirmStatus(null);
      toast.success(`Order is now ${orderStatusLabel[order.status].toLowerCase()}`);
    },
    onError: (error) => {
      setConfirmStatus(null);
      fail(error);
    },
  });

  const verifyPayment = useMutation({
    mutationFn: () => api.post<Order>(`/owner/orders/${orderId}/payment/verify`, { note: note || null }),
    onSuccess: (order) => {
      onOrder(order);
      toast.success('Payment marked as paid');
    },
    onError: fail,
  });

  const rejectPayment = useMutation({
    mutationFn: () => api.post<Order>(`/owner/orders/${orderId}/payment/reject`, { reason: paymentReason }),
    onSuccess: (order) => {
      onOrder(order);
      setPaymentReason('');
      setRejectPaymentOpen(false);
      toast.success('Payment proof rejected. The customer can send a new one.');
    },
    onError: fail,
  });

  if (query.isError) {
    return (
      <>
        <PageHeading title="Order" />
        <ErrorState message="This order could not be loaded." onRetry={() => void query.refetch()} />
      </>
    );
  }

  if (query.isLoading || !query.data) {
    return (
      <>
        <PageHeading title="Order" />
        <div className="h-72 animate-pulse rounded-xl border bg-muted/40" aria-hidden="true" />
      </>
    );
  }

  const order = query.data;
  const nextStatuses = ownerNextStatuses(order);
  const paymentWaiting = order.paymentStatus === 'VERIFICATION_PENDING';

  return (
    <>
      <PageHeading
        eyebrow="Order"
        title={order.orderNumber}
        description={`Placed ${formatDate(order.placedAt)} by ${order.customer.fullName}`}
        actions={
          <Button asChild variant="outline">
            <Link to="/dashboard/orders">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              All orders
            </Link>
          </Button>
        }
      />

      <div className="mb-5 flex flex-wrap gap-2">
        <Badge variant={orderStatusVariant[order.status]}>{orderStatusLabel[order.status]}</Badge>
        <Badge variant={paymentStatusVariant[order.paymentStatus]}>{paymentStatusLabel[order.paymentStatus]}</Badge>
        <Badge variant="outline">{order.deliveryMethod === 'DELIVERY' ? 'Delivery' : 'Pickup'}</Badge>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.3fr_0.7fr] lg:items-start">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Items</CardTitle>
            </CardHeader>
            <CardContent className="divide-y">
              {order.items.map((item) => (
                <div key={item.id} className="flex items-center gap-3 py-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <Package className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{item.productName}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatMoney(item.unitPrice)} × {item.quantity}
                    </p>
                  </div>
                  <p className="text-sm font-medium">{formatMoney(item.lineTotal)}</p>
                </div>
              ))}
              <div className="flex justify-between pt-3 text-base font-semibold">
                <span>Total</span>
                <span>{formatMoney(order.total)}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Move this order</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {nextStatuses.length === 0 ? (
                <p className="text-sm text-muted-foreground">This order is closed. No more changes are possible.</p>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="order-note">Note to the customer (optional)</Label>
                    <Input
                      id="order-note"
                      value={note}
                      maxLength={300}
                      placeholder="For example: ready in 20 minutes"
                      onChange={(event) => setNote(event.target.value)}
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {nextStatuses.map((status) => {
                      const destructive = status === 'REJECTED' || status === 'CANCELLED';
                      return (
                        <Button
                          key={status}
                          variant={status === 'ACCEPTED' ? 'default' : destructive ? 'outline' : 'secondary'}
                          className={destructive ? 'text-destructive' : undefined}
                          isLoading={updateStatus.isPending && confirmStatus === status}
                          onClick={() => {
                            if (destructive) {
                              setConfirmStatus(status);
                              return;
                            }
                            updateStatus.mutate(status);
                          }}
                        >
                          {actionLabel[status] ?? status}
                        </Button>
                      );
                    })}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Progress</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-3">
                {order.history.map((entry) => (
                  <li key={entry.id} className="flex gap-3">
                    <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <Check className="h-3 w-3" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-sm font-medium">{orderStatusLabel[entry.status]}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(entry.createdAt)}
                        {entry.note ? ` · ${entry.note}` : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                Payment check
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Amount</span>
                <span className="font-semibold">{formatMoney(order.total)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Status</span>
                <Badge variant={paymentStatusVariant[order.paymentStatus]}>
                  {paymentStatusLabel[order.paymentStatus]}
                </Badge>
              </div>
              {order.payment?.upiTransactionRef ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">UPI reference</span>
                  <span className="truncate font-medium">{order.payment.upiTransactionRef}</span>
                </div>
              ) : null}
              {order.payment?.submittedAt ? (
                <p className="text-xs text-muted-foreground">
                  Proof sent {formatDate(order.payment.submittedAt)}
                </p>
              ) : null}

              {order.payment?.proofUrl ? (
                <a href={order.payment.proofUrl} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border">
                  <img src={order.payment.proofUrl} alt="Payment proof from the customer" className="max-h-64 w-full object-contain" />
                  <span className="flex items-center gap-1.5 border-t px-3 py-2 text-xs font-medium text-primary">
                    Open full image
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </span>
                </a>
              ) : (
                <p className="rounded-lg border bg-muted/40 p-3 text-xs">The customer has not sent a proof yet.</p>
              )}

              {order.payment?.rejectionReason ? (
                <p className="rounded-lg border border-destructive/25 bg-destructive/[0.04] p-3 text-xs">
                  Last rejection: {order.payment.rejectionReason}
                </p>
              ) : null}

              {paymentWaiting ? (
                <div className="grid gap-2">
                  <Button isLoading={verifyPayment.isPending} onClick={() => verifyPayment.mutate()}>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Mark payment as paid
                  </Button>
                  <Button variant="outline" className="text-destructive" onClick={() => setRejectPaymentOpen(true)}>
                    <X className="h-4 w-4" aria-hidden="true" />
                    Payment not received
                  </Button>
                </div>
              ) : null}

              {order.paymentStatus === 'PAID' ? (
                <p className="rounded-lg border border-success/30 bg-success/[0.06] p-3 text-xs">
                  Payment confirmed{order.payment?.verifiedAt ? ` on ${formatDate(order.payment.verifiedAt)}` : ''}.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Customer and delivery</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="font-medium">{order.customer.fullName}</p>
              <p className="text-muted-foreground">{order.customer.phone ?? order.customer.email}</p>
              {order.deliveryMethod === 'DELIVERY' && order.deliveryAddress ? (
                <div className="border-t pt-2 text-muted-foreground">
                  <p>{order.deliveryAddress.recipientName}</p>
                  <p>{order.deliveryAddress.phone}</p>
                  <p>
                    {order.deliveryAddress.line1}
                    {order.deliveryAddress.line2 ? `, ${order.deliveryAddress.line2}` : ''}
                  </p>
                  <p>
                    {[order.deliveryAddress.city, order.deliveryAddress.state, order.deliveryAddress.postalCode]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                </div>
              ) : (
                <p className="border-t pt-2 text-muted-foreground">Customer collects this order at your shop.</p>
              )}
              {order.customerNote ? (
                <p className="border-t pt-2 text-xs text-muted-foreground">Customer note: {order.customerNote}</p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmStatus !== null}
        title={confirmStatus === 'REJECTED' ? 'Reject this order?' : 'Cancel this order?'}
        description={
          confirmStatus === 'REJECTED'
            ? 'The customer sees the order as rejected. Stock goes back to your catalogue.'
            : 'The customer sees the order as cancelled. Stock goes back to your catalogue.'
        }
        confirmLabel={confirmStatus === 'REJECTED' ? 'Reject order' : 'Cancel order'}
        destructive
        busy={updateStatus.isPending}
        onCancel={() => setConfirmStatus(null)}
        onConfirm={() => {
          if (confirmStatus) updateStatus.mutate(confirmStatus);
        }}
      />

      {confirmStatus ? (
        <div className="mt-4 max-w-md">
          <Label htmlFor="reject-reason">Reason shown to the customer</Label>
          <Input
            id="reject-reason"
            className="mt-1"
            value={rejectReason}
            maxLength={300}
            placeholder="For example: one item is out of stock"
            onChange={(event) => setRejectReason(event.target.value)}
          />
        </div>
      ) : null}

      <ConfirmDialog
        open={rejectPaymentOpen}
        title="Payment not received?"
        description="The customer can send a new screenshot. Add a short reason first."
        confirmLabel="Reject payment"
        destructive
        busy={rejectPayment.isPending}
        onCancel={() => setRejectPaymentOpen(false)}
        onConfirm={() => {
          if (paymentReason.trim().length < 3) {
            toast.error('Add a short reason for the customer');
            return;
          }
          rejectPayment.mutate();
        }}
      />

      {rejectPaymentOpen ? (
        <div className="mt-4 max-w-md">
          <Label htmlFor="payment-reason">Reason</Label>
          <Input
            id="payment-reason"
            className="mt-1"
            value={paymentReason}
            maxLength={300}
            placeholder="For example: the amount does not match"
            onChange={(event) => setPaymentReason(event.target.value)}
          />
        </div>
      ) : null}
    </>
  );
}
