import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BadgeIndianRupee,
  BarChart3,
  BellRing,
  Bike,
  CalendarCheck,
  Check,
  CircleCheck,
  Clock,
  CreditCard,
  LayoutDashboard,
  Link2,
  MapPin,
  MessageSquareText,
  PackageCheck,
  Palette,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Ticket,
  Truck,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CardSkeleton, ErrorState } from '@/components/ui/states';
import { api } from '@/lib/api';
import { usePageMeta } from '@/lib/seo';
import { formatMoney } from '@/lib/utils';
import type { SubscriptionPlan } from '@/types/api';

const features = [
  {
    icon: BadgeIndianRupee,
    title: 'No commission on orders',
    body: 'You keep 100% of every sale. DukaanHub earns only from the flat monthly subscription.',
  },
  {
    icon: CreditCard,
    title: 'Direct UPI payments',
    body: 'Customers pay your UPI ID. You verify each transaction in your dashboard. We never hold your money.',
  },
  {
    icon: Link2,
    title: 'Your own store link',
    body: 'Share your shop link, QR code or product links on WhatsApp, Instagram or your visiting card. Shared links show a photo and details preview.',
  },
  {
    icon: Palette,
    title: 'Storefront you control',
    body: 'Choose colors, fonts and layouts from safe, ready-made options. Your theme is validated JSON, not raw code.',
  },
  {
    icon: ShoppingBag,
    title: 'Orders in one place',
    body: 'Accept, prepare, hand over or deliver. Every order keeps a price snapshot for clean records.',
  },
  {
    icon: Bike,
    title: 'Pickup or delivery',
    body: 'Your staff or your local delivery partner. Set your own delivery fee and availability.',
  },
];

const steps = [
  {
    title: 'Create your account',
    body: 'Register as a shop owner. One account can shop and sell.',
    icon: Store,
  },
  {
    title: 'Set up your shop and choose a plan',
    body: 'Add your shop details, UPI ID and opening hours. Take a plan, then add products while the platform team reviews your shop.',
    icon: MapPin,
  },
  {
    title: 'Go live and share',
    body: 'After approval and payment, your shop goes live. Send your shop link, QR code or product links to customers.',
    icon: PackageCheck,
  },
];

const alsoIncluded = [
  { icon: MessageSquareText, label: 'Reviews and owner replies' },
  { icon: Ticket, label: 'Coupons and favourites' },
  { icon: Users, label: 'Staff roles and delivery tracking' },
  { icon: BellRing, label: 'New-order browser alerts' },
  { icon: BarChart3, label: 'Sales analytics' },
  { icon: MapPin, label: 'Open/closed badge and directions' },
  { icon: CalendarCheck, label: 'Clinic booking pages' },
  { icon: Search, label: 'Marketplace search by city' },
];

export function HomePage() {
  usePageMeta({
    title: 'DukaanHub – Your shop, online',
    description:
      'DukaanHub helps local shops sell online with their own storefront, direct UPI payments and zero commission.',
    path: '/',
  });

  return (
    <>
      <Hero />
      <TrustStrip />
      <section id="for-shops" className="scroll-mt-20 border-t bg-card py-16 sm:py-20">
        <div className="container">
          <div className="max-w-2xl">
            <Badge variant="default">For shop owners</Badge>
            <h2 className="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Everything a local shop needs to sell online
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
              Built for shopkeepers, not developers. Real orders, real customers and real payments, without a
              technical team.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => (
              <Card key={feature.title} className="border-border/80 bg-background">
                <CardHeader className="pb-3">
                  <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <feature.icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <CardTitle>{feature.title}</CardTitle>
                  <CardDescription>{feature.body}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>

          <div className="relative mt-8 overflow-hidden rounded-2xl border border-primary/15 bg-gradient-to-br from-primary/[0.07] via-card to-card p-5 shadow-soft sm:p-7">
            <div
              className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-primary/10 blur-3xl"
              aria-hidden="true"
            />
            <div className="relative flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-soft">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-base font-semibold tracking-tight">Also in every plan</h3>
                  <p className="text-sm text-muted-foreground">
                    Both plans include the full toolkit. Nothing is locked behind a higher tier.
                  </p>
                </div>
              </div>
              <Badge variant="default" className="bg-primary/10">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Included in all plans
              </Badge>
            </div>

            <ul className="relative mt-5 grid gap-3 sm:grid-cols-2">
              {alsoIncluded.map((item) => (
                <li
                  key={item.label}
                  className="flex items-center gap-3 rounded-xl border border-border/70 bg-card px-3.5 py-3 text-sm font-medium shadow-sm transition-colors hover:border-primary/30"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <item.icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="flex-1">{item.label}</span>
                  <CircleCheck className="h-4 w-4 shrink-0 text-primary/70" aria-hidden="true" />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <Pricing />

      <section id="how-it-works" className="scroll-mt-20 border-t py-16 sm:py-20">
        <div className="container">
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
            <div>
              <Badge variant="secondary">How it works</Badge>
              <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">Live in three steps</h2>
              <p className="mt-3 max-w-md text-[15px] leading-relaxed text-muted-foreground">
                No app to install for your customers. They open your link, add products to the cart and pay you
                directly.
              </p>
              <div className="mt-8 flex flex-col gap-3">
                <Button asChild size="lg" className="w-fit">
                  <Link to="/register?accountType=SHOP_OWNER">
                    Create your shop account
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <p className="flex items-start gap-2 text-sm text-muted-foreground">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  Every shop is reviewed by our team and goes live after admin approval and an active plan.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {steps.map((step, index) => (
                <div key={step.title} className="flex gap-4 rounded-xl border bg-card p-5 shadow-soft">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-semibold">
                      <step.icon className="h-4 w-4 text-primary" aria-hidden="true" />
                      {step.title}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
                  </div>
                </div>
              ))}
              <div className="rounded-xl border border-dashed bg-muted/40 p-4 text-sm text-muted-foreground">
                <p className="flex items-start gap-2">
                  <Truck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  Shop owners handle delivery themselves. DukaanHub does not run a central delivery fleet and does not
                  take a cut of delivery charges.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t bg-primary py-14 text-primary-foreground sm:py-16">
        <div className="container flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Ready to take your shop online?</h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-primary-foreground/80">
              Choose the Monthly plan at ₹299 a month or the Yearly plan at ₹3,000 a year. Cancel when you need to.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg" variant="secondary">
              <Link to="/register?accountType=SHOP_OWNER">Start as a shop owner</Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="border-primary-foreground/30 bg-transparent text-primary-foreground hover:bg-primary-foreground/10"
            >
              <Link to="/login">I already have an account</Link>
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden border-b">
      <div className="pointer-events-none absolute inset-0 grid-hairline opacity-[0.35]" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-40 -top-40 h-96 w-96 rounded-full bg-primary/10 blur-3xl" aria-hidden="true" />
      <div className="container relative grid gap-12 py-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:py-24">
        <div className="animate-fade-up">
          <Badge variant="outline" className="gap-1.5 border-primary/25 bg-card">
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Marketplace + your own storefront
          </Badge>
          <h1 className="mt-5 text-4xl font-semibold leading-[1.08] tracking-tight text-balance sm:text-5xl lg:text-[56px]">
            Your dukaan, online.
            <span className="block text-primary">Your customers, direct.</span>
          </h1>
          <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-muted-foreground sm:text-base">
            Build a storefront for your neighbourhood shop, get discovered by nearby customers, and take orders
            without paying commission. Customers pay you through UPI.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button asChild size="lg">
              <Link to="/register?accountType=SHOP_OWNER">
                Create your store
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/marketplace">
                <MapPin className="h-4 w-4" aria-hidden="true" />
                Browse local shops
              </Link>
            </Button>
            <Button asChild size="lg" variant="ghost">
              <a href="#pricing">See plans and pricing</a>
            </Button>
          </div>

          <ul className="mt-8 grid gap-2.5 text-sm text-muted-foreground sm:grid-cols-2">
            {[
              'Zero commission on orders',
              'Direct UPI to your account',
              'Pickup and local delivery',
              'Works on any phone',
            ].map((item) => (
              <li key={item} className="flex items-center gap-2">
                <CircleCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative animate-fade-up lg:pl-6">
          <div className="rounded-2xl border bg-card p-3 shadow-soft">
            <div className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2">
              <span className="flex gap-1.5" aria-hidden="true">
                <span className="h-2 w-2 rounded-full bg-border" />
                <span className="h-2 w-2 rounded-full bg-border" />
                <span className="h-2 w-2 rounded-full bg-border" />
              </span>
              <span className="flex-1 rounded bg-background px-2 py-1 text-[11px] text-muted-foreground">
                dukaanhub.com/shop/your-shop
              </span>
            </div>

            <div className="relative mt-3 overflow-hidden rounded-xl border bg-gradient-to-br from-primary/90 to-primary/70 p-5 text-primary-foreground">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wide text-primary-foreground/70">
                    Storefront preview
                  </p>
                  <p className="mt-1 text-xl font-semibold">Your shop name</p>
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-primary-foreground/80">
                    <MapPin className="h-3 w-3" aria-hidden="true" />
                    Your neighbourhood
                  </p>
                </div>
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-foreground/15">
                  <Store className="h-5 w-5" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-5 flex flex-wrap gap-1.5">
                {['New arrivals', 'Best sellers', 'Offers'].map((tag) => (
                  <span key={tag} className="rounded-full bg-primary-foreground/15 px-2.5 py-1 text-[10px] font-medium">
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              {[0, 1].map((index) => (
                <div key={index} className="rounded-lg border p-3">
                  <div className="h-16 rounded-md bg-gradient-to-br from-muted to-secondary" aria-hidden="true" />
                  <div className="mt-2.5 h-2.5 w-3/4 rounded bg-muted" aria-hidden="true" />
                  <div className="mt-1.5 flex items-center justify-between">
                    <div className="h-2.5 w-10 rounded bg-muted" aria-hidden="true" />
                    <div className="h-6 w-12 rounded-md bg-primary/15" aria-hidden="true" />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between rounded-lg border bg-background px-3 py-2.5">
              <span className="flex items-center gap-2 text-[11px] font-medium">
                <CreditCard className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Pay by UPI
              </span>
              <span className="rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success">
                Direct to shop
              </span>
            </div>
          </div>

          <div className="absolute -bottom-4 -left-2 hidden items-center gap-2 rounded-xl border bg-card px-3.5 py-2.5 shadow-lg sm:flex">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-success/10 text-success">
              <Check className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11px] font-semibold">No commission</p>
              <p className="text-[10px] text-muted-foreground">You keep every rupee</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function TrustStrip() {
  const items = [
    { icon: BadgeIndianRupee, label: 'Flat monthly pricing' },
    { icon: Clock, label: 'Set up in an evening' },
    { icon: ShieldCheck, label: 'Razorpay UPI plan payments' },
    { icon: LayoutDashboard, label: 'Orders in one dashboard' },
  ];
  return (
    <div className="border-b bg-card/60">
      <div className="container grid gap-4 py-5 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item) => (
          <p key={item.label} className="flex items-center gap-2.5 text-sm text-muted-foreground">
            <item.icon className="h-4 w-4 text-primary" aria-hidden="true" />
            {item.label}
          </p>
        ))}
      </div>
    </div>
  );
}

function Pricing() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['subscription-plans'],
    queryFn: () => api.get<SubscriptionPlan[]>('/subscription/plans'),
  });
  const monthlyPrice = data?.find((plan) => plan.billingCycle === 'MONTHLY')?.priceMonthly ?? null;

  return (
    <section id="pricing" className="scroll-mt-20 border-t bg-muted/30 py-16 sm:py-20">
      <div className="container">
        <div>
          <Badge variant="secondary">Pricing</Badge>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">Simple plans. No surprises.</h2>
          <p className="mt-2 max-w-lg text-[15px] text-muted-foreground">
            Choose the Monthly plan or the Yearly plan. Both include all features. Subscription is the only charge.
            Customer orders are paid directly to your UPI ID. Creating your shop is free; it goes live after admin
            approval and with an active plan. Adding products and staff also needs a plan.
          </p>
        </div>

        <div className="mx-auto mt-10 grid max-w-3xl gap-4 sm:grid-cols-2">
          {isLoading
            ? Array.from({ length: 2 }).map((_, index) => <CardSkeleton key={index} rows={4} />)
            : null}
          {isError ? (
            <div className="sm:col-span-2">
              <ErrorState message="The plans could not be loaded from the server." onRetry={() => void refetch()} />
            </div>
          ) : null}
          {data?.map((plan) => {
            const isYearly = plan.billingCycle === 'YEARLY';
            const price = isYearly ? plan.priceYearly : plan.priceMonthly;
            const saving = isYearly && monthlyPrice ? monthlyPrice * 12 - price : 0;
            return (
              <Card
                key={plan.id}
                className={
                  plan.isPopular
                    ? 'relative border-primary/40 bg-card shadow-lg ring-1 ring-primary/20'
                    : 'relative bg-card'
                }
              >
                {plan.isPopular ? (
                  <span className="absolute -top-3 left-5 rounded-full bg-primary px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-primary-foreground">
                    Most popular
                  </span>
                ) : null}
                <CardHeader>
                  <CardTitle className="text-lg">{plan.name}</CardTitle>
                  <CardDescription>{plan.description}</CardDescription>
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="text-3xl font-semibold tracking-tight">{formatMoney(price)}</span>
                    <span className="text-sm text-muted-foreground">/{isYearly ? 'year' : 'month'}</span>
                  </div>
                  {isYearly ? (
                    <p className="text-xs text-success">
                      One payment for 12 months
                      {price > 0 ? ` · about ${formatMoney(Math.round(price / 12))} a month` : ''}
                      {saving > 0 ? ` · save ${formatMoney(saving)} a year` : ''}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">Billed every month. Cancel anytime.</p>
                  )}
                </CardHeader>
                <CardContent>
                  <Button
                    asChild
                    className="w-full"
                    variant={plan.isPopular ? 'default' : 'outline'}
                  >
                    <Link to={`/register?accountType=SHOP_OWNER&plan=${plan.slug}`}>
                      Choose {plan.name}
                    </Link>
                  </Button>
                  <ul className="mt-5 space-y-2.5">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2 text-sm text-muted-foreground">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                        {feature}
                      </li>
                    ))}
                  </ul>
                  {plan.staffLimit !== null ? (
                    <p className="mt-4 text-xs text-muted-foreground">
                      {plan.staffLimit === 0 ? 'Owner-only account' : `Up to ${plan.staffLimit} staff accounts`}
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>

        <p className="mt-6 flex items-start gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          Plan payments are collected by Razorpay (UPI only) and start the plan automatically. Customer order payments
          go directly to the shop and never pass through DukaanHub.
        </p>
      </div>
    </section>
  );
}
