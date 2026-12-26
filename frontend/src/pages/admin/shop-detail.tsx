import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CreditCard, MapPin, ShieldCheck, Star, Store } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/utils';
import type { AdminShopDetail } from '@/types/api';

const shopVariant: Record<string, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  APPROVED: 'success',
  PENDING: 'warning',
  REJECTED: 'destructive',
  SUSPENDED: 'secondary',
};

const planVariant: Record<string, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  ACTIVE: 'success',
  GRACE: 'warning',
  PENDING: 'warning',
  EXPIRED: 'destructive',
  CANCELLED: 'secondary',
};

const planLabel: Record<string, string> = {
  ACTIVE: 'Active',
  GRACE: 'Grace period',
  PENDING: 'Waiting for review',
  EXPIRED: 'Expired',
  CANCELLED: 'Cancelled',
};

export function AdminShopDetailPage() {
  const { shopId = '' } = useParams();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['admin-shop', shopId],
    enabled: Boolean(shopId),
    queryFn: () => api.get<AdminShopDetail>(`/admin/shops/${shopId}`),
  });

  const flags = useMutation({
    mutationFn: (input: { isFeatured?: boolean; isVerified?: boolean }) =>
      api.patch<{ id: string }>(`/admin/shops/${shopId}`, input),
    onSuccess: () => {
      toast.success('Shop settings saved');
      void queryClient.invalidateQueries({ queryKey: ['admin-shop', shopId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-shops'] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The shop settings could not be saved'),
  });

  if (query.isError) {
    return (
      <>
        <PageHeading eyebrow="Admin console" title="Shop details" description="Inspect one shop, its plan and its recent payments." />
        <ErrorState message="This shop could not be loaded." onRetry={() => void query.refetch()} />
      </>
    );
  }
  if (query.isLoading || !query.data) {
    return (
      <>
        <PageHeading eyebrow="Admin console" title="Shop details" description="Inspect one shop, its plan and its recent payments." />
        <div className="h-64 animate-pulse rounded-xl bg-muted/70" />
      </>
    );
  }

  const shop = query.data;
  const subscription = shop.subscription;

  return (
    <>
      <Link to="/admin/shops" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All shops
      </Link>

      <PageHeading
        eyebrow="Admin console"
        title={shop.name}
        description={`/shop/${shop.slug} · joined ${formatDate(shop.createdAt)}`}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              <Store className="h-4 w-4 text-primary" aria-hidden="true" />
              {shop.name}
              <Badge variant={shopVariant[shop.status] ?? 'secondary'}>{shop.status}</Badge>
              {shop.isFeatured ? <Badge>Featured</Badge> : null}
              {shop.isVerified ? (
                <Badge variant="success">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Verified
                </Badge>
              ) : null}
            </CardTitle>
            <CardDescription>
              {shop.addressLine1 ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {shop.addressLine1}, {shop.city ?? ''}
                </span>
              ) : (
                'No address on file'
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Products</p>
                <p className="text-lg font-semibold">{shop.counts.products}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Orders</p>
                <p className="text-lg font-semibold">{shop.counts.orders}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Active staff</p>
                <p className="text-lg font-semibold">{shop.counts.staff}</p>
              </div>
            </div>
            <div className="grid gap-1 text-muted-foreground sm:grid-cols-2">
              <p>
                Owner: <span className="text-foreground">{shop.owner.fullName}</span> · {shop.owner.email}
              </p>
              <p>
                Phone: <span className="text-foreground">{shop.phone ?? shop.owner.phone ?? 'Not given'}</span>
              </p>
              <p>
                UPI: <span className="text-foreground">{shop.upiId ?? 'Not set'}</span>
              </p>
              <p>
                Categories:{' '}
                <span className="text-foreground">
                  {shop.categories.length > 0 ? shop.categories.map((category) => category.name).join(', ') : 'None'}
                </span>
              </p>
            </div>
            {shop.status === 'REJECTED' && shop.rejectionReason ? (
              <p className="rounded-lg bg-destructive/5 px-3 py-2 text-xs text-destructive">Reason: {shop.rejectionReason}</p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Marketplace flags</CardTitle>
            <CardDescription>Featured shops appear first. Verified shops show a trust badge.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between rounded-lg border p-3">
              <span className="flex items-center gap-2 text-sm">
                <Star className="h-4 w-4 text-warning" aria-hidden="true" />
                Featured
              </span>
              <Button
                size="sm"
                variant={shop.isFeatured ? 'default' : 'outline'}
                disabled={flags.isPending}
                onClick={() => flags.mutate({ isFeatured: !shop.isFeatured })}
              >
                {shop.isFeatured ? 'Remove' : 'Feature'}
              </Button>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <span className="flex items-center gap-2 text-sm">
                <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                Verified
              </span>
              <Button
                size="sm"
                variant={shop.isVerified ? 'default' : 'outline'}
                disabled={flags.isPending}
                onClick={() => flags.mutate({ isVerified: !shop.isVerified })}
              >
                {shop.isVerified ? 'Remove' : 'Verify'}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Shop status (approve, reject, suspend) is set from the shops list.</p>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <CreditCard className="h-4 w-4 text-primary" aria-hidden="true" />
                Subscription
              </CardTitle>
              <CardDescription>
                {subscription
                  ? `${subscription.plan.name} · ${subscription.billingCycle === 'YEARLY' ? 'Yearly' : 'Monthly'} · ${formatMoney(subscription.amount)}`
                  : 'This shop has no plan yet, so it stays hidden from customers.'}
              </CardDescription>
            </div>
            {subscription ? (
              <Badge variant={planVariant[subscription.status] ?? 'secondary'}>
                {planLabel[subscription.status] ?? subscription.status}
              </Badge>
            ) : (
              <Badge variant="secondary">No plan</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {subscription ? (
            <div className="grid gap-2 text-sm sm:grid-cols-4">
              <div>
                <p className="text-xs text-muted-foreground">Started</p>
                <p className="font-medium">{formatDate(subscription.startsAt)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Paid until</p>
                <p className="font-medium">{formatDate(subscription.endsAt)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Grace ends</p>
                <p className="font-medium">{formatDate(subscription.graceEndsAt)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Limits</p>
                <p className="font-medium">
                  {subscription.plan.productLimit === null ? 'Unlimited' : `${subscription.plan.productLimit} products`} ·{' '}
                  {subscription.plan.staffLimit === null
                    ? 'Unlimited'
                    : subscription.plan.staffLimit === 0
                      ? 'No staff'
                      : `${subscription.plan.staffLimit} staff`}
                </p>
              </div>
            </div>
          ) : null}

          <div>
            <p className="mb-2 text-sm font-medium">Recent payments</p>
            {shop.payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">No plan payments sent yet.</p>
            ) : (
              <ul className="space-y-2">
                {shop.payments.map((payment) => (
                  <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                    <div>
                      <p className="font-medium">
                        {payment.plan.name} · {formatMoney(payment.amount)} · {payment.billingCycle === 'YEARLY' ? 'Yearly' : 'Monthly'}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Sent {formatDate(payment.submittedAt)}
                        {payment.paymentRef ? ` · UPI ref ${payment.paymentRef}` : ''}
                        {payment.status === 'REJECTED' && payment.rejectionReason ? ` · ${payment.rejectionReason}` : ''}
                      </p>
                    </div>
                    <Badge variant={payment.status === 'APPROVED' ? 'success' : payment.status === 'REJECTED' ? 'destructive' : 'warning'}>
                      {payment.status === 'APPROVED' ? 'Approved' : payment.status === 'REJECTED' ? 'Rejected' : 'In review'}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/admin/subscriptions" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
              Open the plan payments queue
            </Link>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
