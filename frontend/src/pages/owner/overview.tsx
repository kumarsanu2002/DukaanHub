import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  BadgeIndianRupee,
  CalendarClock,
  Check,
  CheckCircle2,
  Circle,
  CircleDollarSign,
  Copy,
  Download,
  MapPin,
  Package,
  QrCode,
  ReceiptText,
  Share2,
  ShieldAlert,
  Stethoscope,
  Store,
} from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { SocialShareLinks } from '@/components/share-buttons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { api } from '@/lib/api';
import { shareOrCopy } from '@/lib/share';
import { daysUntil, formatDate, formatMoney, isPlanActive } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';
import type { DashboardShop, ShopQr } from '@/types/api';

const statusVariant: Record<string, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  APPROVED: 'success',
  PENDING: 'warning',
  REJECTED: 'destructive',
  SUSPENDED: 'secondary',
};

const planVariant: Record<string, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  ACTIVE: 'success',
  GRACE: 'warning',
  PENDING: 'warning',
  PAST_DUE: 'warning',
  EXPIRED: 'destructive',
  CANCELLED: 'secondary',
};

export function OwnerOverviewPage() {
  const user = useAuthStore((state) => state.user);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['owner-shop'],
    queryFn: () => api.get<{ shop: DashboardShop | null }>('/owner/shop'),
  });

  const shop = data?.shop ?? null;
  const isAdminOnly = user && !user.roles.includes('SHOP_OWNER');
  const planActive = isPlanActive(shop?.subscription);

  if (isError) {
    return (
      <>
        <PageHeading title="Overview" />
        <ErrorState message="Your shop data could not be loaded." onRetry={() => void refetch()} />
      </>
    );
  }

  if (isLoading) {
    return (
      <>
        <PageHeading eyebrow="Shop dashboard" title="Overview" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-[116px] animate-pulse rounded-xl border bg-muted/60" />
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeading
        eyebrow="Shop dashboard"
        title={shop ? shop.name : 'Overview'}
        description={
          shop
            ? `Your shop profile is ${shop.status.toLowerCase()}. Here is the current state of your store.`
            : 'Your shop-owner account is ready. Add your shop profile to start selling.'
        }
        actions={
          shop ? <Badge variant={statusVariant[shop.status]}>{shop.status}</Badge> : undefined
        }
      />

      {shop && !planActive ? (
        <div className="mb-5 flex flex-wrap items-start gap-3 rounded-xl border border-warning/30 bg-warning/[0.06] p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{shop.subscription ? 'Your plan has ended' : 'Choose a plan to go live'}</p>
            <p className="mt-0.5 text-muted-foreground">
              {shop.subscription
                ? 'Your shop is hidden from customers, and adding products or inviting staff is locked. Renew your plan to reopen it.'
                : shop.status === 'APPROVED'
                  ? 'Your shop is approved. Take a subscription plan to show it to customers and unlock products and staff.'
                  : 'Take a subscription plan now. Your shop goes live once the platform team approves it and your plan is active.'}
            </p>
          </div>
          <Button asChild size="sm" className="ml-auto shrink-0">
            <Link to="/dashboard/subscription">Choose a plan</Link>
          </Button>
        </div>
      ) : null}

      {isAdminOnly ? (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-warning/25 bg-warning/[0.06] p-4 text-sm">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <div>
            <p className="font-medium">This account is a platform admin account.</p>
            <p className="mt-0.5 text-muted-foreground">
              Admin accounts do not own a shop. Use the admin console to review shops and users.
            </p>
          </div>
          <Button asChild size="sm" variant="outline" className="ml-auto shrink-0">
            <Link to="/admin">Admin console</Link>
          </Button>
        </div>
      ) : null}

      {!shop ? (
        <Card>
          <CardContent className="pt-6">
            <EmptyState
              icon={Store}
              title="No shop profile yet"
              description="Add your shop details, categories, UPI ID and opening hours. New shops go to the platform team for approval. A doctor or clinic can open a clinic profile instead."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button asChild>
                    <Link to="/dashboard/shop">Create your shop</Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link to="/register-clinic">
                      <Stethoscope className="h-4 w-4" aria-hidden="true" />
                      Open a clinic
                    </Link>
                  </Button>
                </div>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              label="Products"
              value={shop.counts.products}
              hint="Items in your catalogue"
              icon={Package}
            />
            <SummaryCard label="Orders" value={shop.counts.orders} hint="All time" icon={ReceiptText} />
            <SummaryCard
              label="Subscription"
              value={shop.subscription ? shop.subscription.plan.name : 'None'}
              hint={subscriptionHint(shop)}
              icon={CircleDollarSign}
            />
            <SummaryCard
              label="Rating"
              value={shop.ratingCount > 0 ? shop.ratingAvg.toFixed(1) : 'New'}
              hint={`${shop.ratingCount} customer review${shop.ratingCount === 1 ? '' : 's'}`}
              icon={BadgeIndianRupee}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
            <Card>
              <CardHeader>
                <CardTitle>Store readiness</CardTitle>
                <CardDescription>Complete these checks before customers can order.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="divide-y">
                  {readinessChecks(shop).map((check) => (
                    <li key={check.label} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                      {check.done ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                      ) : (
                        <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/50" aria-hidden="true" />
                      )}
                      <div>
                        <p className={check.done ? 'text-sm' : 'text-sm font-medium'}>{check.label}</p>
                        <p className="text-xs text-muted-foreground">{check.hint}</p>
                      </div>
                      <span className="ml-auto shrink-0">
                        <Badge variant={check.done ? 'success' : 'secondary'}>
                          {check.done ? 'Done' : 'Pending'}
                        </Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>

            <div className="space-y-5">
              <Card>
                <CardHeader>
                  <CardTitle>Shop details</CardTitle>
                  <CardDescription>These details appear on your public storefront.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <DetailRow label="Store link" value={`/shop/${shop.slug}`} />
                  <DetailRow
                    label="Address"
                    value={[shop.city, shop.status === 'APPROVED' ? null : shop.status].filter(Boolean).join(' · ') || 'Not added'}
                  />
                  <DetailRow label="UPI ID" value={shop.upiId ?? 'Not added'} />
                  <DetailRow
                    label="Fulfilment"
                    value={[
                      shop.pickupEnabled ? 'Pickup' : null,
                      shop.deliveryEnabled ? 'Delivery' : null,
                    ]
                      .filter(Boolean)
                      .join(' and ')}
                  />
                  <p className="flex items-start gap-2 border-t pt-3 text-xs text-muted-foreground">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                            Keep these details current. They appear on your public storefront.
                  </p>
                </CardContent>
              </Card>

              <ShopQrCard />

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-primary" aria-hidden="true" />
                    Billing
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {shop.subscription ? (
                    <div className="space-y-3 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Plan</span>
                        <span className="font-medium">
                          {shop.subscription.plan.name} ·{' '}
                          {formatMoney(
                            shop.subscription.billingCycle === 'MONTHLY'
                              ? shop.subscription.plan.priceMonthly
                              : shop.subscription.plan.priceYearly,
                          )}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Status</span>
                        <Badge variant={planVariant[shop.subscription.status]}>{shop.subscription.status}</Badge>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Renews</span>
                        <span className="font-medium">{formatDate(shop.subscription.endsAt)}</span>
                      </div>
                      {daysLeftLabel(shop.subscription.endsAt) ? (
                        <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                          {daysLeftLabel(shop.subscription.endsAt)}
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <div className="space-y-3 text-sm text-muted-foreground">
                      <div>
                        <p>No plan is active for this shop.</p>
                        <p className="mt-1 text-xs">
                          Customers cannot see the shop, and products and staff need a plan. Choose a plan to go live.
                        </p>
                      </div>
                      <Button asChild size="sm">
                        <Link to="/dashboard/subscription">Choose a plan</Link>
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function ShopQrCard() {
  const [copied, setCopied] = useState(false);
  const qrQuery = useQuery({
    queryKey: ['owner-shop-qr'],
    queryFn: () => api.get<ShopQr>('/owner/shop/qr'),
  });
  const qr = qrQuery.data;

  const copyLink = async () => {
    if (!qr) return;
    try {
      await navigator.clipboard.writeText(qr.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('The link could not be copied. Select the link and copy it.');
    }
  };

  const shareText = 'Visit my shop on DukaanHub';
  const shareNative = async () => {
    if (!qr) return;
    const result = await shareOrCopy({ title: shareText, text: shareText, url: qr.url });
    if (result === 'copied') toast.message('Link copied. Paste it in your app to share.');
    if (result === 'failed') toast.error('The link could not be copied. Select the link and copy it.');
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <QrCode className="h-4 w-4 text-primary" aria-hidden="true" />
          Shop QR poster
        </CardTitle>
        <CardDescription>
          Print this branded A4 poster and place it at your counter. Customers scan the QR in the middle to order online from your shop.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {qrQuery.isError ? (
          <div className="space-y-2 text-sm text-muted-foreground">
            <p>Your QR poster could not be loaded.</p>
            <Button size="sm" variant="outline" onClick={() => void qrQuery.refetch()}>
              Try again
            </Button>
          </div>
        ) : !qr ? (
          <div className="mx-auto aspect-[210/297] w-full max-w-[250px] animate-pulse rounded-xl border bg-muted/60" aria-hidden="true" />
        ) : (
          <div className="space-y-3">
            <div className="mx-auto w-full max-w-[250px] overflow-hidden rounded-xl border bg-white shadow-sm">
              <div className="flex items-center justify-between bg-primary px-3 py-2.5 text-primary-foreground">
                <span className="flex items-center gap-1.5 text-sm font-bold">
                  <span className="flex h-5 w-5 items-center justify-center rounded-md bg-white text-[10px] font-bold text-primary">D</span>
                  DukaanHub
                </span>
                <span className="text-[7px] font-semibold tracking-wide opacity-85">SCAN. ORDER. PAY.</span>
              </div>
              <div className="h-1 bg-accent" />
              <div className="px-3 py-3 text-center">
                <span className="inline-block rounded-full bg-secondary px-2 py-0.5 text-[6.5px] font-bold tracking-wide text-primary">
                  SCAN TO ORDER ONLINE
                </span>
                <p className="mt-2 truncate text-sm font-bold leading-tight">{qr.name}</p>
                <p className="mt-0.5 truncate text-[8px] text-muted-foreground">
                  {qr.city ? `${qr.city} | Order online from this shop` : 'Order online from this shop'}
                </p>
                <div className="mx-auto my-2.5 w-fit rounded-lg border-2 border-primary bg-white p-2">
                  <img
                    src={qr.pngDataUrl}
                    alt={`QR code poster for ${qr.name}`}
                    width={144}
                    height={144}
                    className="h-36 w-36"
                  />
                </div>
                <p className="text-[11px] font-bold leading-tight">Scan to order online</p>
                <p className="mt-1 text-[7.5px] leading-snug text-muted-foreground">
                  Open your phone camera and point it at the QR code. Add products to your cart and pay by UPI.
                </p>
                <p className="mt-1.5 truncate text-[7.5px] text-primary">{qr.url}</p>
                <div className="mt-2 border-t pt-1.5 text-left">
                  <p className="text-[8px] font-bold">Powered by DukaanHub</p>
                  <p className="text-[7px] text-muted-foreground">Create your own online shop in minutes.</p>
                </div>
              </div>
              <div className="bg-primary px-2 py-1 text-center text-[6.5px] font-medium text-primary-foreground">
                DukaanHub | Online shops for every business
              </div>
            </div>
            <p className="break-all rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">{qr.url}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" asChild>
                <a href={qr.pdfDataUrl} download={qr.fileName}>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download PDF poster
                </a>
              </Button>
              <Button size="sm" variant="outline" onClick={() => void copyLink()}>
                {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                {copied ? 'Link copied' : 'Copy link'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => void shareNative()}>
                <Share2 className="h-4 w-4" aria-hidden="true" />
                Share
              </Button>
            </div>

            <SocialShareLinks url={qr.url} text={shareText} />
            <p className="text-xs text-muted-foreground">
              The PDF is a ready-to-print A4 page. The QR opens your public store page. It works while your shop is approved and your plan is active.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SummaryCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  hint: string;
  icon: typeof Package;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
          <p className="mt-2 truncate text-2xl font-semibold tracking-tight">{value}</p>
          <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
        </div>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
    </Card>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

function subscriptionHint(shop: DashboardShop) {
  if (!shop.subscription) return 'Choose a plan to go live';
  const days = daysUntil(shop.subscription.endsAt);
  if (days === null) return shop.subscription.status;
  if (days < 0) return 'Expired';
  return `${days} day${days === 1 ? '' : 's'} left`;
}

function daysLeftLabel(endsAt: string | null) {
  const days = daysUntil(endsAt);
  if (days === null) return null;
  if (days < 0) return 'This subscription has expired. Renewal keeps your shop visible.';
  if (days <= 7) return `Renew in ${days} day${days === 1 ? '' : 's'} to avoid interruption.`;
  return null;
}

function readinessChecks(shop: DashboardShop) {
  return [
    {
      label: 'Shop approved',
      hint: 'The marketplace team reviews every shop.',
      done: shop.status === 'APPROVED',
    },
    {
      label: 'UPI ID added',
      hint: 'Customers pay you directly through UPI.',
      done: Boolean(shop.upiId),
    },
    {
      label: 'Active subscription',
      hint: 'The shop needs an active plan to go live and to add products and staff.',
      done: isPlanActive(shop.subscription),
    },
    {
      label: 'Products added',
      hint: 'Add at least one product so customers can order.',
      done: shop.counts.products > 0,
    },
    {
      label: 'Fulfilment configured',
      hint: 'Enable pickup, delivery, or both.',
      done: shop.pickupEnabled || shop.deliveryEnabled,
    },
  ];
}
