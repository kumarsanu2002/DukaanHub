import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ExternalLink, ReceiptText, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Label } from '@/components/ui/label';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/utils';
import type { AdminSubscriptionPayment, SubscriptionPaymentStatus } from '@/types/api';

type Filter = SubscriptionPaymentStatus | 'ALL';

const statusVariant: Record<SubscriptionPaymentStatus, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  APPROVED: 'success',
  PENDING: 'warning',
  REJECTED: 'destructive',
  CANCELLED: 'secondary',
};

const statusLabel: Record<SubscriptionPaymentStatus, string> = {
  APPROVED: 'Approved',
  PENDING: 'Pending',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};

const filterLabels: Record<Filter, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  ALL: 'All payments',
};

export function AdminSubscriptionsPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Filter>('ALL');
  const [page, setPage] = useState(1);
  const [approving, setApproving] = useState<AdminSubscriptionPayment | null>(null);
  const [rejecting, setRejecting] = useState<AdminSubscriptionPayment | null>(null);
  const [reason, setReason] = useState('');

  const query = useQuery({
    queryKey: ['admin-subscriptions', status, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), perPage: '10' });
      if (status !== 'ALL') params.set('status', status);
      return api.getPage<AdminSubscriptionPayment>(`/admin/subscriptions?${params.toString()}`);
    },
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-subscriptions'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
  };

  const approve = useMutation({
    mutationFn: (payment: AdminSubscriptionPayment) => api.post(`/admin/subscriptions/${payment.id}/approve`),
    onSuccess: (_, payment) => {
      toast.success(`${payment.shop.name} is now on ${payment.plan.name}`);
      setApproving(null);
      refresh();
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The payment could not be approved'),
  });

  const reject = useMutation({
    mutationFn: (input: { payment: AdminSubscriptionPayment; reason: string }) =>
      api.post(`/admin/subscriptions/${input.payment.id}/reject`, { reason: input.reason }),
    onSuccess: (_, input) => {
      toast.success(`Payment from ${input.payment.shop.name} rejected`);
      setRejecting(null);
      setReason('');
      refresh();
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The payment could not be rejected'),
  });

  const items = query.data?.items ?? [];
  const meta = query.data?.meta;

  return (
    <>
      <PageHeading
        eyebrow="Admin console"
        title="Plan payments"
        description="Plan payments are collected by Razorpay (UPI only) and activate automatically. Older manual UPI payments still need a check here."
      />

      <Card>
        <CardContent className="pt-5">
          <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Payment status filter">
            {(['ALL', 'APPROVED', 'PENDING', 'REJECTED', 'CANCELLED'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={status === value}
                onClick={() => {
                  setStatus(value);
                  setPage(1);
                }}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  status === value
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border text-muted-foreground hover:bg-muted'
                }`}
              >
                {filterLabels[value]}
              </button>
            ))}
          </div>

          {query.isError ? (
            <ErrorState message="Plan payments could not be loaded." onRetry={() => void query.refetch()} />
          ) : query.isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <div key={index} className="h-32 animate-pulse rounded-xl bg-muted/70" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              title={status === 'PENDING' ? 'No payments waiting' : 'No payments here'}
              description={
                status === 'PENDING'
                  ? 'Razorpay payments confirm on their own. Only legacy manual payments wait here for review.'
                  : 'Try a different filter.'
              }
            />
          ) : (
            <ul className="space-y-3">
              {items.map((payment) => (
                <li key={payment.id} className="rounded-xl border p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{payment.shop.name}</p>
                        <Badge variant={statusVariant[payment.status]}>{statusLabel[payment.status]}</Badge>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {payment.plan.name} · {payment.billingCycle === 'YEARLY' ? 'Yearly' : 'Monthly'} ·{' '}
                        {payment.method === 'RAZORPAY' ? 'Razorpay UPI' : 'Manual UPI'} ·{' '}
                        <span className="font-medium text-foreground">{formatMoney(payment.amount)}</span>
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {payment.shop.owner.fullName} · {payment.shop.owner.email}
                      </p>
                      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span>Sent {formatDate(payment.submittedAt)}</span>
                        {payment.method === 'RAZORPAY' ? (
                          <span>
                            Razorpay id: {payment.gatewayPaymentId ?? 'Waiting for confirmation'}
                          </span>
                        ) : (
                          <>
                            <span>UPI ref: {payment.paymentRef ?? 'Not given'}</span>
                            {payment.proofUrl ? (
                              <a
                                href={payment.proofUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                              >
                                View screenshot
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                            ) : (
                              <span>No screenshot</span>
                            )}
                          </>
                        )}
                        {payment.reviewedAt ? (
                          <span>
                            {payment.method === 'MANUAL' ? 'Reviewed' : 'Confirmed'} {formatDate(payment.reviewedAt)}
                          </span>
                        ) : null}
                      </p>
                      {payment.status === 'APPROVED' && payment.periodEndsAt ? (
                        <p className="mt-1.5 text-xs text-muted-foreground">
                          Plan runs {formatDate(payment.periodStartsAt)} to {formatDate(payment.periodEndsAt)}
                        </p>
                      ) : null}
                      {payment.status === 'REJECTED' && payment.rejectionReason ? (
                        <p className="mt-2 rounded-lg bg-destructive/5 px-2.5 py-1.5 text-xs text-destructive">
                          Reason: {payment.rejectionReason}
                        </p>
                      ) : null}
                    </div>

                    {payment.status === 'PENDING' && payment.method === 'MANUAL' ? (
                      <div className="flex shrink-0 flex-wrap gap-2 lg:justify-end">
                        <Button size="sm" onClick={() => setApproving(payment)}>
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-destructive"
                          onClick={() => {
                            setRejecting(payment);
                            setReason('');
                          }}
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Reject
                        </Button>
                      </div>
                    ) : null}
                    {payment.status === 'PENDING' && payment.method === 'RAZORPAY' ? (
                      <p className="text-xs text-muted-foreground lg:max-w-[200px] lg:text-right">
                        Waiting for Razorpay to confirm this payment. It cannot be approved or rejected by hand.
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {meta && meta.totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-between border-t pt-4">
              <p className="text-xs text-muted-foreground">
                Page {meta.page} of {meta.totalPages}
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={meta.page <= 1} onClick={() => setPage((value) => value - 1)}>
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(approving)}
        title="Approve this payment?"
        description={
          approving
            ? `${approving.shop.name} gets the ${approving.plan.name} plan for ${approving.billingCycle === 'YEARLY' ? 'one year' : 'one month'}. A renewal adds to the current end date.`
            : ''
        }
        confirmLabel="Approve payment"
        busy={approve.isPending}
        onCancel={() => setApproving(null)}
        onConfirm={() => {
          if (approving) approve.mutate(approving);
        }}
      />

      {rejecting ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="reject-payment-title" className="w-full max-w-md rounded-xl border bg-card p-5 shadow-xl">
            <h2 id="reject-payment-title" className="text-base font-semibold">
              Reject payment from {rejecting.shop.name}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              The owner sees this reason and can send a new payment with the correct reference.
            </p>
            <div className="mt-4 space-y-2">
              <Label htmlFor="payment-reason">Reason</Label>
              <textarea
                id="payment-reason"
                rows={4}
                value={reason}
                maxLength={300}
                onChange={(event) => setReason(event.target.value)}
                placeholder="For example: no payment with this UPI reference was received."
                className="flex w-full rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {reason.trim().length < 3 ? <p className="text-xs text-muted-foreground">A short reason is required.</p> : null}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setRejecting(null)} disabled={reject.isPending}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                isLoading={reject.isPending}
                disabled={reason.trim().length < 3}
                onClick={() => reject.mutate({ payment: rejecting, reason: reason.trim() })}
              >
                Reject payment
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
