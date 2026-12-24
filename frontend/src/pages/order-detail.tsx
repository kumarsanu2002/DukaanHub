import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ImagePlus,
  Package,
  QrCode,
  Star,
  Store,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { orderStatusLabel, orderStatusVariant, paymentStatusLabel, paymentStatusVariant } from '@/lib/orders';
import { formatDate, formatMoney } from '@/lib/utils';
import type { Order } from '@/types/api';

export function OrderDetailPage() {
  const { orderId = '' } = useParams();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [transactionRef, setTransactionRef] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');

  const submitReview = useMutation({
    mutationFn: () => api.post('/reviews', { orderId, rating, comment: comment.trim() || null }),
    onSuccess: () => {
      toast.success('Thanks for your review');
      void queryClient.invalidateQueries({ queryKey: ['order', orderId] });
      void queryClient.invalidateQueries({ queryKey: ['shop-reviews'] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The review could not be saved'),
  });

  const query = useQuery({
    queryKey: ['order', orderId],
    queryFn: () => api.get<Order>(`/orders/${orderId}`),
    enabled: Boolean(orderId),
    refetchInterval: 20_000,
  });

  const onOrder = (order: Order) => {
    queryClient.setQueryData(['order', orderId], order);
    void queryClient.invalidateQueries({ queryKey: ['orders'] });
  };

  const uploadProof = useMutation({
    mutationFn: async () => {
      if (!proofFile) throw new Error('Choose a screenshot of your payment');
      const formData = new FormData();
      formData.append('proof', proofFile);
      if (transactionRef.trim()) formData.append('upiTransactionRef', transactionRef.trim());
      return api.upload<Order>(`/orders/${orderId}/payment-proof`, formData);
    },
    onSuccess: (order) => {
      onOrder(order);
      setProofFile(null);
      setTransactionRef('');
      if (fileRef.current) fileRef.current.value = '';
      toast.success('Payment proof sent. The shop will check it.');
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? error.message : 'The payment proof could not be uploaded'),
  });

  const cancel = useMutation({
    mutationFn: () => api.post<Order>(`/orders/${orderId}/cancel`, { reason: cancelReason || null }),
    onSuccess: (order) => {
      onOrder(order);
      setCancelOpen(false);
      toast.success('Order cancelled');
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The order could not be cancelled'),
  });

  if (query.isError) {
    return (
      <div className="container py-16">
        <ErrorState message="This order could not be loaded." onRetry={() => void query.refetch()} />
      </div>
    );
  }

  if (query.isLoading || !query.data) {
    return (
      <div className="container py-12" aria-hidden="true">
        <div className="h-64 animate-pulse rounded-xl border bg-muted/40" />
      </div>
    );
  }

  const order = query.data;
  const canCancel = order.status === 'PENDING';
  const needsPayment =
    order.paymentStatus === 'UNPAID' || order.paymentStatus === 'REJECTED';
  const showQr = needsPayment && order.upi && order.status !== 'CANCELLED' && order.status !== 'REJECTED';

  const copyUpi = async () => {
    if (!order.upi?.shopUpiId) return;
    try {
      await navigator.clipboard.writeText(order.upi.shopUpiId);
      toast.success('UPI ID copied');
    } catch {
      toast.error('Could not copy. Select the UPI ID and copy it.');
    }
  };

  return (
    <div className="container py-10">
      <Link
        to="/orders"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All orders
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Order</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{order.orderNumber}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Placed {formatDate(order.placedAt)} at{' '}
            <Link to={`/shop/${order.shop.slug}`} className="text-primary hover:underline">
              {order.shop.name}
            </Link>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant={orderStatusVariant[order.status]}>{orderStatusLabel[order.status]}</Badge>
          <Badge variant={paymentStatusVariant[order.paymentStatus]}>
            {paymentStatusLabel[order.paymentStatus]}
          </Badge>
          <Badge variant="outline">{order.deliveryMethod === 'DELIVERY' ? 'Delivery' : 'Pickup'}</Badge>
        </div>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1.3fr_0.7fr] lg:items-start">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Items</CardTitle>
            </CardHeader>
            <CardContent className="divide-y">
              {order.items.map((item) => (
                <div key={item.id} className="flex items-center gap-3 py-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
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

              <div className="space-y-1.5 pt-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>{formatMoney(order.subtotal)}</span>
                </div>
                {order.taxTotal > 0 ? (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Tax</span>
                    <span>{formatMoney(order.taxTotal)}</span>
                  </div>
                ) : null}
                {order.deliveryMethod === 'DELIVERY' ? (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Delivery</span>
                    <span>{order.deliveryFee > 0 ? formatMoney(order.deliveryFee) : 'Free'}</span>
                  </div>
                ) : null}
                {order.discountTotal > 0 ? (
                  <div className="flex justify-between text-success">
                    <span>Coupon{order.couponCode ? ` ${order.couponCode}` : ''}</span>
                    <span>−{formatMoney(order.discountTotal)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between border-t pt-2 text-base font-semibold">
                  <span>Total</span>
                  <span>{formatMoney(order.total)}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {order.status === 'DELIVERED' && order.paymentStatus === 'PAID' ? (
            <Card>
              <CardHeader>
                <CardTitle>{order.review ? 'Your review' : `Rate ${order.shop.name}`}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {order.review ? (
                  <>
                    <span className="flex items-center gap-1" aria-label={`${order.review.rating} out of 5 stars`}>
                      {Array.from({ length: 5 }).map((_, index) => (
                        <Star key={index} className={index < order.review!.rating ? 'h-4 w-4 fill-warning text-warning' : 'h-4 w-4 text-muted-foreground/40'} aria-hidden="true" />
                      ))}
                    </span>
                    {order.review.comment ? <p className="text-sm text-muted-foreground">{order.review.comment}</p> : null}
                    {order.review.ownerReply ? (
                      <div className="rounded-lg bg-muted/60 p-3 text-sm">
                        <p className="text-xs font-semibold">Reply from {order.shop.name}</p>
                        <p className="mt-1 text-muted-foreground">{order.review.ownerReply}</p>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <>
                    <p className="text-sm text-muted-foreground">How was your order from {order.shop.name}?</p>
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((value) => (
                        <button key={value} type="button" onClick={() => setRating(value)} aria-label={`${value} star${value === 1 ? '' : 's'}`} aria-pressed={rating === value}>
                          <Star className={value <= rating ? 'h-6 w-6 fill-warning text-warning' : 'h-6 w-6 text-muted-foreground/40'} aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={3}
                      maxLength={1000}
                      placeholder="Tell other buyers about the products and service (optional)."
                      className="flex w-full rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      value={comment}
                      onChange={(event) => setComment(event.target.value)}
                    />
                    <Button isLoading={submitReview.isPending} onClick={() => submitReview.mutate()}>
                      Submit review
                    </Button>
                  </>
                )}
              </CardContent>
            </Card>
          ) : null}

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
              {order.cancelReason ? (
                <p className="mt-4 rounded-lg border border-destructive/20 bg-destructive/[0.04] p-3 text-xs">
                  {order.cancelReason}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <QrCode className="h-4 w-4 text-primary" aria-hidden="true" />
                Pay this shop
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {order.paymentStatus === 'PAID' ? (
                <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/[0.06] p-3">
                  <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                  <span>The shop confirmed your payment.</span>
                </div>
              ) : null}

              {order.paymentStatus === 'VERIFICATION_PENDING' ? (
                <div className="space-y-2">
                  <p className="rounded-lg border bg-muted/40 p-3 text-xs">
                    Your proof is with the shop. This page updates when the shop checks it.
                  </p>
                  {order.payment?.proofUrl ? (
                    <a
                      href={order.payment.proofUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex text-xs font-medium text-primary hover:underline"
                    >
                      View the proof you sent
                    </a>
                  ) : null}
                </div>
              ) : null}

              {order.paymentStatus === 'REJECTED' ? (
                <p className="rounded-lg border border-destructive/25 bg-destructive/[0.04] p-3 text-xs">
                  The shop did not accept the last proof
                  {order.payment?.rejectionReason ? `: ${order.payment.rejectionReason}` : '.'} Send a clear screenshot
                  again.
                </p>
              ) : null}

              {showQr && order.upi ? (
                <div className="space-y-3">
                  {order.upi.shopUpiQrUrl || order.upi.qrDataUrl ? (
                    <div className="rounded-xl border bg-white p-3">
                      <img
                        src={order.upi.shopUpiQrUrl ?? order.upi.qrDataUrl ?? ''}
                        alt={`UPI QR code for ${formatMoney(order.upi.amount)} to ${order.upi.shopUpiName}`}
                        className="mx-auto h-44 w-44 object-contain"
                      />
                    </div>
                  ) : null}
                  <p className="text-center text-lg font-semibold">{formatMoney(order.total)}</p>
                  {order.upi.shopUpiId ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Shop UPI ID</p>
                        <p className="truncate font-medium">{order.upi.shopUpiId}</p>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => void copyUpi()}>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy
                      </Button>
                    </div>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    Scan this code in any UPI app{order.upi.shopUpiId ? ' or pay to the ID above' : ''}. Pay {formatMoney(order.upi.amount)} and add your UPI reference number below.
                  </p>
                </div>
              ) : null}

              {needsPayment && !order.upi && order.status !== 'CANCELLED' && order.status !== 'REJECTED' ? (
                <p className="rounded-lg border bg-muted/40 p-3 text-xs">
                  This shop has not added UPI details. Call the shop and ask how to pay.
                </p>
              ) : null}

              {needsPayment ? (
                <div className="space-y-3 border-t pt-3">
                  <div className="space-y-2">
                    <Label htmlFor="payment-proof">Payment screenshot</Label>
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/30 px-4 py-3 text-sm hover:bg-muted/60"
                    >
                      <ImagePlus className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      {proofFile ? proofFile.name : 'Choose an image'}
                    </button>
                    <input
                      ref={fileRef}
                      id="payment-proof"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(event) => setProofFile(event.target.files?.[0] ?? null)}
                    />
                    <p className="text-[11px] text-muted-foreground">JPEG, PNG or WebP up to 5 MB.</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="upi-ref">UPI reference (optional)</Label>
                    <Input
                      id="upi-ref"
                      value={transactionRef}
                      maxLength={64}
                      placeholder="For example 123456789012"
                      onChange={(event) => setTransactionRef(event.target.value)}
                    />
                  </div>
                  <Button
                    className="w-full"
                    isLoading={uploadProof.isPending}
                    disabled={!proofFile}
                    onClick={() => uploadProof.mutate()}
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    Send payment proof
                  </Button>
                </div>
              ) : null}

              {canCancel ? (
                <Button variant="outline" className="w-full" onClick={() => setCancelOpen(true)}>
                  Cancel order
                </Button>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Store className="h-4 w-4 text-primary" aria-hidden="true" />
                {order.deliveryMethod === 'DELIVERY' ? 'Delivery details' : 'Pickup details'}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {order.deliveryMethod === 'DELIVERY' && order.deliveryAddress ? (
                <>
                  <p className="font-medium">{order.deliveryAddress.recipientName}</p>
                  <p className="text-muted-foreground">{order.deliveryAddress.phone}</p>
                  <p className="text-muted-foreground">
                    {order.deliveryAddress.line1}
                    {order.deliveryAddress.line2 ? `, ${order.deliveryAddress.line2}` : ''}
                    <br />
                    {[
                      order.deliveryAddress.city,
                      order.deliveryAddress.state,
                      order.deliveryAddress.postalCode,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                </>
              ) : (
                <p className="text-muted-foreground">
                  Collect from {order.shop.name}
                  {order.shop.addressLine1 ? `, ${order.shop.addressLine1}` : ''}
                  {order.shop.city ? `, ${order.shop.city}` : ''}.
                </p>
              )}
              {order.shop.phone ? (
                <a href={`tel:${order.shop.phone}`} className="block text-primary hover:underline">
                  Call the shop
                </a>
              ) : null}
              {order.customerNote ? (
                <p className="border-t pt-2 text-xs text-muted-foreground">Your note: {order.customerNote}</p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel this order?"
        description="The shop will not prepare this order. You can place a new order later."
        confirmLabel="Cancel order"
        destructive
        busy={cancel.isPending}
        onCancel={() => setCancelOpen(false)}
        onConfirm={() => cancel.mutate()}
      />

      {cancelOpen ? (
        <div className="container mt-4 max-w-md">
          <Label htmlFor="cancel-reason">Reason (optional)</Label>
          <Input
            id="cancel-reason"
            className="mt-1"
            value={cancelReason}
            maxLength={300}
            onChange={(event) => setCancelReason(event.target.value)}
          />
        </div>
      ) : null}
    </div>
  );
}
