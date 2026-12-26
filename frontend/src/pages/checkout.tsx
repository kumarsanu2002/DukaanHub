import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, Bike, CheckCircle2, Package, Store } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label, FieldError } from '@/components/ui/label';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { cn, formatMoney } from '@/lib/utils';
import type { Cart, CheckoutQuote, Order, SavedAddress } from '@/types/api';

const schema = z
  .object({
    deliveryMethod: z.enum(['DELIVERY', 'PICKUP']),
    recipientName: z.string().trim().max(120),
    phone: z.string().trim().max(20),
    line1: z.string().trim().max(200),
    line2: z.string().trim().max(200),
    city: z.string().trim().max(80),
    state: z.string().trim().max(80),
    postalCode: z.string().trim().max(10),
    customerNote: z.string().trim().max(500),
  })
  .superRefine((value, ctx) => {
    if (value.deliveryMethod !== 'DELIVERY') return;
    const required: Array<[keyof typeof value, string]> = [
      ['recipientName', 'Enter the name of the person who receives the order'],
      ['phone', 'Enter a phone number'],
      ['line1', 'Enter the delivery address'],
      ['city', 'Enter the city'],
      ['state', 'Enter the state'],
      ['postalCode', 'Enter the postal code'],
    ];
    for (const [field, message] of required) {
      if (!String(value[field] ?? '').trim()) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message });
    }
    if (value.phone && !/^[0-9+\-\s]{7,20}$/.test(value.phone)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['phone'], message: 'Enter a valid phone number' });
    }
    if (value.postalCode && !/^[0-9]{5,6}$/.test(value.postalCode)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['postalCode'], message: 'Enter a valid postal code' });
    }
  });

type FormValues = z.infer<typeof schema>;

export function CheckoutPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [couponInput, setCouponInput] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const addressesQuery = useQuery({
    queryKey: ['addresses'],
    queryFn: () => api.get<SavedAddress[]>('/addresses'),
  });

  const cartQuery = useQuery({
    queryKey: ['cart'],
    queryFn: () => api.get<Cart>('/cart'),
  });

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      deliveryMethod: 'DELIVERY',
      recipientName: '',
      phone: '',
      line1: '',
      line2: '',
      city: '',
      state: '',
      postalCode: '',
      customerNote: '',
    },
  });

  const deliveryMethod = watch('deliveryMethod');

  const quoteQuery = useQuery({
    queryKey: ['checkout-quote', deliveryMethod, couponCode],
    queryFn: () =>
      api.get<CheckoutQuote>(
        `/orders/checkout-summary?deliveryMethod=${deliveryMethod}${couponCode ? `&couponCode=${encodeURIComponent(couponCode)}` : ''}`,
      ),
    enabled: Boolean(cartQuery.data && cartQuery.data.items.length > 0),
  });

  const placeOrder = useMutation({
    mutationFn: (values: FormValues) =>
      api.post<Order>('/orders', {
        deliveryMethod: values.deliveryMethod,
        customerNote: values.customerNote || null,
        couponCode: quote?.couponCode ?? null,
        ...(values.deliveryMethod === 'DELIVERY'
          ? {
              deliveryAddress: {
                recipientName: values.recipientName,
                phone: values.phone,
                line1: values.line1,
                line2: values.line2 || null,
                city: values.city,
                state: values.state,
                postalCode: values.postalCode,
              },
            }
          : {}),
      }),
    onSuccess: (order) => {
      queryClient.setQueryData(['cart'], undefined);
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      toast.success(`Order ${order.orderNumber} placed`);
      navigate(`/orders/${order.id}`);
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'The order could not be placed');
    },
  });

  if (cartQuery.isError) {
    return (
      <div className="container py-16">
        <ErrorState message="Your cart could not be loaded." onRetry={() => void cartQuery.refetch()} />
      </div>
    );
  }

  if (cartQuery.isLoading) {
    return (
      <div className="container py-12" aria-hidden="true">
        <div className="h-64 animate-pulse rounded-xl border bg-muted/40" />
      </div>
    );
  }

  const cart = cartQuery.data;
  if (!cart || cart.items.length === 0) {
    return (
      <div className="container py-16">
        <EmptyState
          icon={Package}
          title="Your cart is empty"
          description="Add products from a shop before you check out."
          action={
            <Button asChild>
              <Link to="/marketplace">Find a shop</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const quote = quoteQuery.data;
  const shop = quote?.shop ?? cart.shop;

  return (
    <div className="container py-10">
      <Link
        to="/cart"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to cart
      </Link>

      <div className="mb-6 mt-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">Checkout</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Place your order</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          You pay {cart.shop?.name ?? 'the shop'} directly by UPI after you place the order.
        </p>
      </div>

      <form
        onSubmit={handleSubmit((values) => placeOrder.mutate(values))}
        noValidate
        className="grid gap-5 lg:grid-cols-[1.35fr_0.65fr] lg:items-start"
      >
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>How do you get the order?</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  ['DELIVERY', 'Delivery', Bike, shop?.deliveryEnabled ?? true],
                  ['PICKUP', 'Pickup', Store, shop?.pickupEnabled ?? true],
                ] as const
              ).map(([value, label, Icon, allowed]) => (
                <button
                  key={value}
                  type="button"
                  disabled={!allowed}
                  onClick={() => setValue('deliveryMethod', value, { shouldValidate: false })}
                  aria-pressed={deliveryMethod === value}
                  className={cn(
                    'flex items-start gap-3 rounded-xl border p-4 text-left transition-colors disabled:opacity-50',
                    deliveryMethod === value ? 'border-primary bg-primary/[0.04]' : 'hover:bg-muted/60',
                  )}
                >
                  <Icon className="mt-0.5 h-5 w-5 text-primary" aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-medium">{label}</span>
                    <span className="block text-xs text-muted-foreground">
                      {value === 'DELIVERY'
                        ? quote
                          ? quote.deliveryFee > 0
                            ? `${formatMoney(quote.deliveryFee)} delivery fee`
                            : 'Free delivery'
                          : 'Sent to your address'
                        : 'Collect from the shop'}
                    </span>
                  </span>
                  {deliveryMethod === value ? <CheckCircle2 className="ml-auto h-4 w-4 text-primary" aria-hidden="true" /> : null}
                </button>
              ))}
            </CardContent>
          </Card>

          {deliveryMethod === 'DELIVERY' ? (
            <Card>
              <CardHeader>
                <CardTitle>Delivery address</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                {(addressesQuery.data?.length ?? 0) > 0 ? (
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="saved-address">Use a saved address</Label>
                    <select
                      id="saved-address"
                      defaultValue=""
                      className="flex h-10 w-full rounded-lg border border-input bg-card px-3 text-sm"
                      onChange={(event) => {
                        const chosen = addressesQuery.data?.find((address) => address.id === event.target.value);
                        if (!chosen) return;
                        setValue('recipientName', chosen.recipientName);
                        setValue('phone', chosen.phone);
                        setValue('line1', chosen.line1);
                        setValue('line2', chosen.line2 ?? '');
                        setValue('city', chosen.city);
                        setValue('state', chosen.state);
                        setValue('postalCode', chosen.postalCode);
                      }}
                    >
                      <option value="">Enter a new address</option>
                      {addressesQuery.data?.map((address) => (
                        <option key={address.id} value={address.id}>
                          {address.label} · {address.line1}, {address.city}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                <div className="space-y-2">
                  <Label htmlFor="recipientName">Name</Label>
                  <Input id="recipientName" aria-invalid={Boolean(errors.recipientName)} {...register('recipientName')} />
                  <FieldError message={errors.recipientName?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone</Label>
                  <Input id="phone" inputMode="tel" aria-invalid={Boolean(errors.phone)} {...register('phone')} />
                  <FieldError message={errors.phone?.message} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="line1">Address</Label>
                  <Input id="line1" placeholder="House, street, area" aria-invalid={Boolean(errors.line1)} {...register('line1')} />
                  <FieldError message={errors.line1?.message} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="line2">Landmark (optional)</Label>
                  <Input id="line2" {...register('line2')} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="city">City</Label>
                  <Input id="city" aria-invalid={Boolean(errors.city)} {...register('city')} />
                  <FieldError message={errors.city?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="state">State</Label>
                  <Input id="state" aria-invalid={Boolean(errors.state)} {...register('state')} />
                  <FieldError message={errors.state?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="postalCode">Postal code</Label>
                  <Input id="postalCode" inputMode="numeric" aria-invalid={Boolean(errors.postalCode)} {...register('postalCode')} />
                  <FieldError message={errors.postalCode?.message} />
                </div>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Note for the shop (optional)</CardTitle>
            </CardHeader>
            <CardContent>
              <textarea
                id="customerNote"
                rows={3}
                maxLength={500}
                placeholder="For example: ring the bell twice."
                className="flex w-full rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                {...register('customerNote')}
              />
            </CardContent>
          </Card>
        </div>

        <Card className="lg:sticky lg:top-24">
          <CardContent className="space-y-3 pt-5 text-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Your order</h2>
              {shop ? (
                <Link to={`/shop/${shop.slug}`} className="text-xs text-primary hover:underline">
                  Change items
                </Link>
              ) : null}
            </div>

            <ul className="space-y-2">
              {cart.items.map((item) => (
                <li key={item.id} className="flex justify-between gap-3">
                  <span className="text-muted-foreground">
                    {item.name} × {item.quantity}
                  </span>
                  <span>{formatMoney(item.lineTotal)}</span>
                </li>
              ))}
            </ul>

            <div className="space-y-1.5 border-t pt-3">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span>{formatMoney(quote?.subtotal ?? cart.totals.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tax</span>
                <span>{formatMoney(quote?.taxTotal ?? cart.totals.taxTotal)}</span>
              </div>
              {deliveryMethod === 'DELIVERY' ? (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Delivery</span>
                  <span>{quote ? formatMoney(quote.deliveryFee) : '—'}</span>
                </div>
              ) : null}
              {quote && quote.discountTotal > 0 ? (
                <div className="flex justify-between text-success">
                  <span>Coupon {quote.couponCode}</span>
                  <span>−{formatMoney(quote.discountTotal)}</span>
                </div>
              ) : null}
            </div>

            <div className="space-y-1.5 border-t pt-3">
              <div className="flex gap-2">
                <Input
                  aria-label="Coupon code"
                  placeholder="Coupon code"
                  value={couponInput}
                  maxLength={32}
                  onChange={(event) => setCouponInput(event.target.value.toUpperCase())}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCouponCode(couponInput.trim())}
                >
                  Apply
                </Button>
              </div>
              {couponCode ? (
                <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => { setCouponCode(''); setCouponInput(''); }}>
                  Remove coupon {couponCode}
                </button>
              ) : null}
              {quoteQuery.isError && couponCode ? (
                <p className="text-xs text-destructive">{quoteQuery.error instanceof ApiError ? quoteQuery.error.message : 'This coupon did not work.'}</p>
              ) : null}
            </div>

            <div className="flex justify-between border-t pt-3 text-base font-semibold">
              <span>Total</span>
              <span>{quote ? formatMoney(quote.total) : '—'}</span>
            </div>

            {quote && quote.minOrderShortfall > 0 ? (
              <p className="rounded-lg border border-warning/30 bg-warning/[0.06] p-3 text-xs">
                This shop needs a minimum order of {formatMoney(quote.minOrderAmount)}.
              </p>
            ) : null}

            {quoteQuery.isError ? <ErrorState message="The total could not be checked." /> : null}

            <Button
              type="submit"
              size="lg"
              className="w-full"
              isLoading={placeOrder.isPending || isSubmitting}
              disabled={!quote || quote.minOrderShortfall > 0 || quoteQuery.isLoading}
            >
              Place order
            </Button>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Badge variant="outline">UPI</Badge>
              Pay the shop after you place the order. DukaanHub takes no commission.
            </p>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
