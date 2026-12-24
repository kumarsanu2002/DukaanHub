import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, CreditCard, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/utils';
import type {
  OwnerSubscriptionData,
  RazorpayOrderResponse,
  SubscriptionPaymentRecord,
  SubscriptionPlan,
} from '@/types/api';

const statusVariant: Record<string, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  ACTIVE: 'success',
  GRACE: 'warning',
  PENDING: 'warning',
  EXPIRED: 'destructive',
  CANCELLED: 'secondary',
};

const statusLabel: Record<string, string> = {
  ACTIVE: 'Active',
  GRACE: 'Grace period',
  PENDING: 'Waiting for review',
  EXPIRED: 'Expired',
  CANCELLED: 'Cancelled',
};

const paymentVariant: Record<string, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  APPROVED: 'success',
  PENDING: 'warning',
  REJECTED: 'destructive',
  CANCELLED: 'secondary',
};

const paymentLabel: Record<string, string> = {
  APPROVED: 'Approved',
  PENDING: 'In review',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};

type RazorpayCheckoutResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayFailureResponse = {
  error?: { description?: string; reason?: string };
};

type RazorpayCheckoutOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: { name?: string; email?: string; contact?: string };
  theme?: { color?: string };
  method?: Record<string, boolean>;
  config?: Record<string, unknown>;
  handler?: (response: RazorpayCheckoutResponse) => void;
  modal?: { ondismiss?: () => void };
};

type RazorpayInstance = {
  open: () => void;
  close: () => void;
  on: (event: string, handler: (response: RazorpayFailureResponse) => void) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => RazorpayInstance;
  }
}

class PaymentDismissedError extends Error {}
class PaymentFailedError extends Error {}

let checkoutScriptPromise: Promise<void> | null = null;

/** Loads checkout.js only when the owner starts a payment. */
function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (!checkoutScriptPromise) {
    checkoutScriptPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>('script[data-razorpay-checkout]');
      const script = existing ?? document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.dataset.razorpayCheckout = 'true';
      const onLoad = () => resolve();
      const onError = () => {
        checkoutScriptPromise = null;
        script.remove();
        reject(new Error('The Razorpay checkout could not load. Check your connection and try again.'));
      };
      script.addEventListener('load', onLoad);
      script.addEventListener('error', onError);
      if (!existing) document.head.appendChild(script);
    });
  }
  return checkoutScriptPromise;
}

function PaymentRow({ payment }: { payment: SubscriptionPaymentRecord }) {
  const isGateway = payment.method === 'RAZORPAY';
  return (
    <li className="rounded-xl border p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">
            {payment.plan.name} · {isGateway ? 'Razorpay UPI' : 'Manual UPI'} · {formatMoney(payment.amount)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Sent {formatDate(payment.submittedAt)}
            {!isGateway && payment.paymentRef ? ` · UPI ref ${payment.paymentRef}` : ''}
            {isGateway && payment.gatewayPaymentId ? ` · Razorpay ${payment.gatewayPaymentId}` : ''}
            {payment.reviewedAt ? ` · ${isGateway ? 'Confirmed' : 'Reviewed'} ${formatDate(payment.reviewedAt)}` : ''}
          </p>
          {payment.status === 'REJECTED' && payment.rejectionReason ? (
            <p className="mt-1.5 rounded-lg bg-destructive/5 px-2.5 py-1.5 text-xs text-destructive">
              Reason: {payment.rejectionReason}
            </p>
          ) : null}
        </div>
        <Badge variant={paymentVariant[payment.status] ?? 'secondary'}>
          {paymentLabel[payment.status] ?? payment.status}
        </Badge>
      </div>
    </li>
  );
}

export function OwnerSubscriptionPage() {
  const queryClient = useQueryClient();
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);

  const subscriptionQuery = useQuery({
    queryKey: ['owner-subscription'],
    queryFn: () => api.get<OwnerSubscriptionData>('/owner/subscription'),
  });
  const plansQuery = useQuery({
    queryKey: ['subscription-plans'],
    queryFn: () => api.get<SubscriptionPlan[]>('/subscription/plans'),
  });

  const startCheckout = async (plan: SubscriptionPlan) => {
    const order = await api.post<RazorpayOrderResponse>('/owner/subscription/razorpay/order', { planId: plan.id });
    await loadRazorpayCheckout();
    if (!window.Razorpay) throw new Error('The Razorpay checkout could not load. Check your connection and try again.');

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const checkout = new window.Razorpay!({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: 'DukaanHub',
        description: `${order.planName} · ${order.billingCycle === 'YEARLY' ? '1 year' : '1 month'}`,
        order_id: order.orderId,
        prefill: order.prefill,
        theme: { color: '#0f766e' },
        // Plan payments use UPI only. Cards, net banking, wallets and pay later
        // are hidden and switched off.
        method: { upi: true, card: false, netbanking: false, wallet: false, emi: false, paylater: false },
        config: {
          display: {
            blocks: { upi: { name: 'Pay with UPI', instruments: [{ method: 'upi' }] } },
            sequence: ['block.upi'],
            preferences: { show_default_blocks: false },
          },
        },
        handler: (response) => {
          settled = true;
          // The server checks the signature and the payment with Razorpay
          // before the plan becomes active.
          api
            .post<SubscriptionPaymentRecord>('/owner/subscription/razorpay/verify', {
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            })
            .then(() => resolve())
            .catch((error) => reject(error));
        },
        modal: {
          ondismiss: () => {
            if (!settled) {
              settled = true;
              reject(new PaymentDismissedError());
            }
          },
        },
      });

      checkout.on('payment.failed', (response) => {
        if (settled) return;
        settled = true;
        checkout.close();
        reject(new PaymentFailedError(response.error?.description ?? 'The UPI payment failed. Try again.'));
      });

      checkout.open();
    });
  };

  const pay = useMutation({
    mutationFn: (plan: SubscriptionPlan) => startCheckout(plan),
    onSuccess: () => {
      toast.success('Payment received. Your plan is now active.');
      setSelectedPlanId(null);
      void queryClient.invalidateQueries({ queryKey: ['owner-subscription'] });
    },
    onError: (error) => {
      if (error instanceof PaymentDismissedError) {
        toast.info('Payment window closed. Your plan is not changed.');
        return;
      }
      if (error instanceof PaymentFailedError) {
        toast.error(error.message);
        return;
      }
      toast.error(
        error instanceof ApiError || error instanceof Error ? error.message : 'The payment could not be started',
      );
    },
  });

  const data = subscriptionQuery.data;
  const plans = plansQuery.data ?? [];
  const subscription = data?.subscription ?? null;
  const pending = data?.pendingPayment ?? null;
  const gatewayEnabled = Boolean(data?.gateway.enabled);
  const canPay = Boolean(data) && !pending && gatewayEnabled;

  return (
    <>
      <PageHeading
        eyebrow="Plan and billing"
        title="Subscription plan"
        description="Choose a plan and pay by UPI through Razorpay. Your plan starts as soon as Razorpay confirms the payment. Your shop is visible to customers only after admin approval and with an active plan."
      />

      {subscriptionQuery.isError ? (
        <ErrorState message="Your plan details could not be loaded." onRetry={() => void subscriptionQuery.refetch()} />
      ) : subscriptionQuery.isLoading ? (
        <div className="h-36 animate-pulse rounded-xl bg-muted/70" />
      ) : (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-primary" aria-hidden="true" />
                  Current plan
                </CardTitle>
                <CardDescription>
                  {subscription
                    ? `${subscription.plan.name} · ${subscription.billingCycle === 'YEARLY' ? 'Yearly' : 'Monthly'} billing`
                    : 'Your shop has no plan yet. Choose one below to go live.'}
                </CardDescription>
              </div>
              {subscription ? (
                <Badge variant={statusVariant[subscription.status] ?? 'secondary'}>
                  {statusLabel[subscription.status] ?? subscription.status}
                </Badge>
              ) : (
                <Badge variant="secondary">No plan</Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {subscription ? (
              <div className="grid gap-2 text-sm sm:grid-cols-3">
                <div>
                  <p className="text-xs text-muted-foreground">Started</p>
                  <p className="font-medium">{formatDate(subscription.startsAt)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Paid until</p>
                  <p className="font-medium">{formatDate(subscription.endsAt)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">
                    {subscription.status === 'GRACE' ? 'Grace ends' : 'Grace period ends'}
                  </p>
                  <p className="font-medium">{formatDate(subscription.graceEndsAt)}</p>
                </div>
              </div>
            ) : null}

            {!subscription ? (
              <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                Your shop is hidden from customers until you choose a plan. Adding products and inviting staff also need
                an active plan.
              </p>
            ) : null}

            {subscription?.status === 'ACTIVE' && subscription.daysLeft !== null ? (
              <p className="text-sm text-muted-foreground">
                {subscription.daysLeft} day{subscription.daysLeft === 1 ? '' : 's'} left. After that you get{' '}
                {data?.graceDays ?? 7} days of grace to renew.
              </p>
            ) : null}

            {subscription?.status === 'GRACE' ? (
              <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                Your paid period has ended. Your plan stays active until {formatDate(subscription.graceEndsAt)}. Renew before
                then to keep your shop visible and keep your product and staff limits.
              </p>
            ) : null}

            {subscription?.status === 'EXPIRED' ? (
              <p className="flex items-start gap-2 rounded-lg bg-destructive/5 px-3 py-2 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                Your plan has expired. Your shop is hidden from customers. Your data is safe, and your shop shows again as soon
                as you renew. New products and staff invites are also blocked.
              </p>
            ) : null}

            {subscription && (subscription.plan.productLimit !== null || subscription.plan.staffLimit !== null) ? (
              <p className="text-xs text-muted-foreground">
                Limits: {subscription.plan.productLimit === null ? 'Unlimited products' : `${subscription.plan.productLimit} products`} ·{' '}
                {subscription.plan.staffLimit === null
                  ? 'Unlimited staff'
                  : subscription.plan.staffLimit === 0
                    ? 'No staff accounts'
                    : `${subscription.plan.staffLimit} staff accounts`}
              </p>
            ) : null}

            {pending ? (
              <p className="flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                Your older {pending.plan.name} manual payment of {formatMoney(pending.amount)} sent on{' '}
                {formatDate(pending.submittedAt)} is waiting for review. You can pay online after the team reviews it.
              </p>
            ) : null}
          </CardContent>
        </Card>
      )}

      <section className="mt-6" aria-labelledby="plans-title">
        <div className="mb-3">
          <h2 id="plans-title" className="text-base font-semibold">
            Plans
          </h2>
          <p className="text-sm text-muted-foreground">
            Choose the Monthly plan or the Yearly plan. Both include all features.
          </p>
        </div>

        {plansQuery.isError ? (
          <ErrorState message="Plans could not be loaded." onRetry={() => void plansQuery.refetch()} />
        ) : plansQuery.isLoading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {Array.from({ length: 2 }).map((_, index) => (
              <div key={index} className="h-64 animate-pulse rounded-xl bg-muted/70" />
            ))}
          </div>
        ) : plans.length === 0 ? (
          <EmptyState icon={CreditCard} title="No plans yet" description="The platform team has not published a plan." />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {plans.map((plan) => {
              const isYearly = plan.billingCycle === 'YEARLY';
              const price = isYearly ? plan.priceYearly : plan.priceMonthly;
              const isCurrent =
                subscription?.plan.id === plan.id && (subscription.status === 'ACTIVE' || subscription.status === 'GRACE');
              const busy = pay.isPending && selectedPlanId === plan.id;
              return (
                <Card key={plan.id} className={plan.isPopular ? 'border-primary/40' : ''}>
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-base">{plan.name}</CardTitle>
                      {plan.isPopular ? <Badge>Most popular</Badge> : null}
                    </div>
                    <CardDescription>{plan.description}</CardDescription>
                    <p className="pt-1 text-2xl font-semibold">
                      {formatMoney(price)}
                      <span className="text-sm font-normal text-muted-foreground">/{isYearly ? 'year' : 'month'}</span>
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <ul className="space-y-1.5 text-sm text-muted-foreground">
                      {plan.features.map((feature) => (
                        <li key={feature} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                          {feature}
                        </li>
                      ))}
                    </ul>
                    <Button
                      className="w-full"
                      variant={isCurrent ? 'outline' : plan.isPopular ? 'default' : 'outline'}
                      disabled={!canPay || pay.isPending}
                      isLoading={busy}
                      onClick={() => {
                        setSelectedPlanId(plan.id);
                        pay.mutate(plan);
                      }}
                    >
                      {isCurrent ? `Renew for ${formatMoney(price)}` : `Pay ${formatMoney(price)} with UPI`}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {data && !gatewayEnabled ? (
          <p className="mt-4 flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Online plan payments are not set up yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server to accept
            UPI plan payments.
          </p>
        ) : (
          <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            Plan payments go through Razorpay Checkout and use UPI only. The plan starts automatically after Razorpay
            confirms the payment. Customer order payments in your shop stay manual UPI.
          </p>
        )}
      </section>

      {data && data.payments.length > 0 ? (
        <section className="mt-6" aria-labelledby="history-title">
          <h2 id="history-title" className="mb-3 text-base font-semibold">
            Payment history
          </h2>
          <ul className="space-y-2.5">
            {data.payments.map((payment) => (
              <PaymentRow key={payment.id} payment={payment} />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
