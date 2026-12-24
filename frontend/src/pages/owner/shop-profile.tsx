import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, Clock, ImageIcon, MapPin, Save, Store } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { ImageUploader } from '@/components/image-uploader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label, FieldError } from '@/components/ui/label';
import { ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { DashboardShop, MarketplaceCategory } from '@/types/api';

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
type Day = (typeof DAYS)[number];

type HoursState = Record<Day, { enabled: boolean; open: string; close: string }>;

const defaultHours: HoursState = {
  monday: { enabled: true, open: '10:00', close: '20:00' },
  tuesday: { enabled: true, open: '10:00', close: '20:00' },
  wednesday: { enabled: true, open: '10:00', close: '20:00' },
  thursday: { enabled: true, open: '10:00', close: '20:00' },
  friday: { enabled: true, open: '10:00', close: '20:00' },
  saturday: { enabled: true, open: '10:00', close: '21:00' },
  sunday: { enabled: false, open: '11:00', close: '18:00' },
};

const numberString = (min: number, max: number, required = false) =>
  z
    .string()
    .trim()
    .refine((value) => {
      if (!value) return !required;
      const parsed = Number(value);
      return Number.isFinite(parsed) && parsed >= min && parsed <= max;
    }, 'Enter a valid number');

const schema = z.object({
  name: z.string().trim().min(2, 'Enter your shop name').max(120),
  description: z.string().trim().max(2000).optional(),
  phone: z.string().trim().regex(/^[0-9+\-\s]{7,20}$/, 'Enter a valid phone number'),
  email: z.string().trim().email('Enter a valid email address').or(z.literal('')).optional(),
  addressLine1: z.string().trim().min(3, 'Enter your shop address').max(200),
  addressLine2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(2, 'Enter your city').max(80),
  state: z.string().trim().max(80).optional(),
  postalCode: z.string().trim().regex(/^[0-9]{5,6}$/, 'Use a 5 or 6 digit postal code').or(z.literal('')).optional(),
  latitude: numberString(-90, 90),
  longitude: numberString(-180, 180),
  upiId: z
    .string()
    .trim()
    .refine((value) => !value || /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(value), 'Enter a UPI ID like shop@upi'),
  upiName: z.string().trim().max(120).optional(),
  deliveryPaid: z.boolean(),
  deliveryFee: numberString(0, 5000, false),
  minOrderAmount: numberString(0, 100000, true),
  pickupEnabled: z.boolean(),
  deliveryEnabled: z.boolean(),
}).superRefine((value, ctx) => {
  if (value.deliveryEnabled && value.deliveryPaid && !(Number(value.deliveryFee) > 0)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['deliveryFee'], message: 'Enter a delivery fee above ₹0, or choose Free delivery' });
  }
});

type FormValues = z.infer<typeof schema>;

const statusVariant: Record<string, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  APPROVED: 'success',
  PENDING: 'warning',
  REJECTED: 'destructive',
  SUSPENDED: 'secondary',
};

function hoursFromShop(shop: DashboardShop | null): HoursState {
  if (!shop?.openingHours) return defaultHours;
  const next = { ...defaultHours };
  for (const day of DAYS) {
    const value = shop.openingHours[day];
    next[day] = value
      ? { enabled: true, open: value.open, close: value.close }
      : { enabled: false, open: defaultHours[day].open, close: defaultHours[day].close };
  }
  return next;
}

export function ShopProfilePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [logo, setLogo] = useState<string[]>([]);
  const [banner, setBanner] = useState<string[]>([]);
  const [upiQr, setUpiQr] = useState<string[]>([]);
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [hours, setHours] = useState<HoursState>(defaultHours);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  const shopQuery = useQuery({
    queryKey: ['owner-shop'],
    queryFn: () => api.get<{ shop: DashboardShop | null }>('/owner/shop'),
  });
  const categoriesQuery = useQuery({
    queryKey: ['marketplace-categories'],
    queryFn: () => api.get<MarketplaceCategory[]>('/marketplace/categories'),
  });

  const shop = shopQuery.data?.shop ?? null;

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      description: '',
      phone: '',
      email: '',
      addressLine1: '',
      addressLine2: '',
      city: '',
      state: '',
      postalCode: '',
      latitude: '',
      longitude: '',
      upiId: '',
      upiName: '',
      deliveryPaid: false,
      deliveryFee: '',
      minOrderAmount: '0',
      pickupEnabled: true,
      deliveryEnabled: true,
    },
  });

  const pickupEnabled = watch('pickupEnabled');
  const deliveryEnabled = watch('deliveryEnabled');
  const deliveryPaid = watch('deliveryPaid');

  useEffect(() => {
    if (!shop) return;
    reset({
      name: shop.name,
      description: shop.description ?? '',
      phone: shop.phone ?? '',
      email: shop.email ?? '',
      addressLine1: shop.addressLine1 ?? '',
      addressLine2: shop.addressLine2 ?? '',
      city: shop.city ?? '',
      state: shop.state ?? '',
      postalCode: shop.postalCode ?? '',
      latitude: shop.latitude !== null ? String(shop.latitude) : '',
      longitude: shop.longitude !== null ? String(shop.longitude) : '',
      upiId: shop.upiId ?? '',
      upiName: shop.upiName ?? '',
      deliveryPaid: shop.deliveryFee > 0,
      deliveryFee: shop.deliveryFee > 0 ? String(shop.deliveryFee) : '',
      minOrderAmount: String(shop.minOrderAmount),
      pickupEnabled: shop.pickupEnabled,
      deliveryEnabled: shop.deliveryEnabled,
    });
    setLogo(shop.logoUrl ? [shop.logoUrl] : []);
    setBanner(shop.bannerUrl ? [shop.bannerUrl] : []);
    setUpiQr(shop.upiQrUrl ? [shop.upiQrUrl] : []);
    setCategoryIds(shop.categories.map((category) => category.id));
    setHours(hoursFromShop(shop));
  }, [shop, reset]);

  const toggleCategory = (id: string) => {
    setCategoryError(null);
    setCategoryIds((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : current.length >= 5 ? current : [...current, id],
    );
  };

  const setDay = (day: Day, patch: Partial<HoursState[Day]>) => {
    setHours((current) => ({ ...current, [day]: { ...current[day], ...patch } }));
  };

  const onSubmit = async (values: FormValues) => {
    if (categoryIds.length === 0) {
      setCategoryError('Select at least one category');
      return;
    }

    const openingHours = Object.fromEntries(
      DAYS.map((day) => [day, hours[day].enabled ? { open: hours[day].open, close: hours[day].close } : null]),
    );

    const payload = {
      name: values.name,
      description: values.description || null,
      phone: values.phone,
      email: values.email || null,
      addressLine1: values.addressLine1,
      addressLine2: values.addressLine2 || null,
      city: values.city,
      state: values.state || null,
      postalCode: values.postalCode || null,
      latitude: values.latitude ? Number(values.latitude) : null,
      longitude: values.longitude ? Number(values.longitude) : null,
      upiId: values.upiId || null,
      upiName: values.upiName || null,
      upiQrUrl: upiQr[0] ?? null,
      deliveryFee: values.deliveryEnabled && values.deliveryPaid ? Number(values.deliveryFee || 0) : 0,
      minOrderAmount: Number(values.minOrderAmount || 0),
      pickupEnabled: values.pickupEnabled,
      deliveryEnabled: values.deliveryEnabled,
      categoryIds,
      logoUrl: logo[0] ?? null,
      bannerUrl: banner[0] ?? null,
      openingHours,
    };

    try {
      if (shop) {
        await api.patch('/owner/shop', payload);
        toast.success('Shop details saved');
      } else {
        await api.post('/shops', payload);
        toast.success('Shop submitted for approval');
      }
      await queryClient.invalidateQueries({ queryKey: ['owner-shop'] });
      void queryClient.invalidateQueries({ queryKey: ['owner-context'] });
      if (!shop) navigate('/dashboard');
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'The shop details could not be saved');
    }
  };

  if (shopQuery.isError) {
    return (
      <>
        <PageHeading title="My shop" />
        <ErrorState message="The shop details could not be loaded." onRetry={() => void shopQuery.refetch()} />
      </>
    );
  }

  if (shopQuery.isLoading) {
    return (
      <>
        <PageHeading title="My shop" />
        <div className="h-96 animate-pulse rounded-xl border bg-muted/60" aria-hidden="true" />
      </>
    );
  }

  return (
    <>
      <PageHeading
        eyebrow={shop ? 'My shop' : 'Shop setup'}
        title={shop ? 'Shop profile' : 'Create your shop'}
        description={
          shop
            ? 'Customers see these details on your storefront. Keep your contact details and UPI ID current.'
            : 'Add your shop details. Every shop is reviewed by the platform team and needs an active plan before it appears to customers.'
        }
        actions={
          shop ? (
            <Badge variant={statusVariant[shop.status] ?? 'secondary'}>{shop.status}</Badge>
          ) : undefined
        }
      />

      {shop?.status === 'REJECTED' && shop.rejectionReason ? (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-destructive/25 bg-destructive/5 p-4 text-sm">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <p className="font-medium text-destructive">Changes requested</p>
            <p className="mt-0.5 text-muted-foreground">{shop.rejectionReason}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Update your details below. The platform team reviews the shop again after you save.
            </p>
          </div>
        </div>
      ) : null}

      {shop?.status === 'PENDING' ? (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/[0.06] p-4 text-sm">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <div>
            <p className="font-medium">Waiting for approval</p>
            <p className="mt-0.5 text-muted-foreground">
              You can set up categories now. Choose a plan to add products and staff. Customers see the shop after approval
              and an active plan.
            </p>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
          <div className="space-y-5">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Store className="h-4 w-4 text-primary" aria-hidden="true" />
                  Shop details
                </CardTitle>
                <CardDescription>The name and description customers see first.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="name">Shop name</Label>
                  <Input id="name" aria-invalid={Boolean(errors.name)} {...register('name')} />
                  <FieldError message={errors.name?.message} />
                  {shop ? (
                    <p className="text-[11px] text-muted-foreground">
                      Storefront:{' '}
                      <a
                        href={`/shop/${shop.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-primary hover:underline"
                      >
                        /shop/{shop.slug}
                      </a>
                      {' · '}Search and share page:{' '}
                      <a
                        href={`/store/${shop.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-primary hover:underline"
                      >
                        /store/{shop.slug}
                      </a>
                    </p>
                  ) : null}
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="description">Description</Label>
                  <textarea
                    id="description"
                    rows={3}
                    className="flex w-full rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                    placeholder="What does your shop sell? What makes it special?"
                    {...register('description')}
                  />
                  <FieldError message={errors.description?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone number</Label>
                  <Input id="phone" type="tel" aria-invalid={Boolean(errors.phone)} {...register('phone')} />
                  <FieldError message={errors.phone?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" aria-invalid={Boolean(errors.email)} {...register('email')} />
                  <FieldError message={errors.email?.message} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
                  Address and location
                </CardTitle>
                <CardDescription>Customers use this to find and visit your shop.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="addressLine1">Address line 1</Label>
                  <Input id="addressLine1" aria-invalid={Boolean(errors.addressLine1)} {...register('addressLine1')} />
                  <FieldError message={errors.addressLine1?.message} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="addressLine2">Address line 2</Label>
                  <Input id="addressLine2" {...register('addressLine2')} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="city">City</Label>
                  <Input id="city" aria-invalid={Boolean(errors.city)} {...register('city')} />
                  <FieldError message={errors.city?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="state">State</Label>
                  <Input id="state" {...register('state')} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="postalCode">Postal code</Label>
                  <Input id="postalCode" inputMode="numeric" aria-invalid={Boolean(errors.postalCode)} {...register('postalCode')} />
                  <FieldError message={errors.postalCode?.message} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="latitude">Latitude</Label>
                    <Input id="latitude" placeholder="18.5204" {...register('latitude')} />
                    <FieldError message={errors.latitude?.message} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="longitude">Longitude</Label>
                    <Input id="longitude" placeholder="73.8567" {...register('longitude')} />
                    <FieldError message={errors.longitude?.message} />
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground sm:col-span-2">
                  Optional. Add both numbers so customers who tap “Use my location” can find you by distance. Without
                  them your shop still shows in the list, but not in nearby results.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
                  Opening hours
                </CardTitle>
                <CardDescription>Leave a day closed if you do not trade then.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {DAYS.map((day) => (
                  <div
                    key={day}
                    className={cn(
                      'grid grid-cols-[110px_auto_1fr] items-center gap-2 rounded-lg px-2 py-1.5 sm:grid-cols-[120px_auto_1fr_1fr]',
                      !hours[day].enabled && 'bg-muted/40',
                    )}
                  >
                    <label className="flex items-center gap-2 text-sm capitalize">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-input accent-[hsl(var(--primary))]"
                        checked={hours[day].enabled}
                        onChange={(event) => setDay(day, { enabled: event.target.checked })}
                      />
                      {day}
                    </label>
                    {hours[day].enabled ? (
                      <>
                        <span className="hidden text-xs text-muted-foreground sm:inline">Open</span>
                        <Input
                          type="time"
                          value={hours[day].open}
                          aria-label={`${day} opening time`}
                          onChange={(event) => setDay(day, { open: event.target.value })}
                        />
                        <Input
                          type="time"
                          value={hours[day].close}
                          aria-label={`${day} closing time`}
                          onChange={(event) => setDay(day, { close: event.target.value })}
                        />
                      </>
                    ) : (
                      <span className="col-span-2 text-xs text-muted-foreground">Closed</span>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-5">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 text-primary" aria-hidden="true" />
                  Branding
                </CardTitle>
                <CardDescription>Logo and banner appear on your storefront.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label className="mb-2 block">Shop logo</Label>
                  <ImageUploader value={logo} onChange={setLogo} max={1} label="Upload logo" />
                </div>
                <div>
                  <Label className="mb-2 block">Shop banner</Label>
                  <ImageUploader
                    value={banner}
                    onChange={setBanner}
                    max={1}
                    label="Upload banner"
                    hint="Wide image works best"
                    previewClassName="h-24"
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Categories</CardTitle>
                <CardDescription>Pick up to five marketplace categories.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-2">
                  {(categoriesQuery.data ?? []).map((category) => {
                    const active = categoryIds.includes(category.id);
                    return (
                      <button
                        key={category.id}
                        type="button"
                        onClick={() => toggleCategory(category.id)}
                        aria-pressed={active}
                        className={cn(
                          'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                          active
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border text-muted-foreground hover:bg-muted',
                        )}
                      >
                        {category.name}
                      </button>
                    );
                  })}
                </div>
                {categoriesQuery.isLoading ? <p className="text-xs text-muted-foreground">Loading categories…</p> : null}
                {categoryError ? <p className="mt-2 text-[13px] font-medium text-destructive">{categoryError}</p> : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Payments and fulfilment</CardTitle>
                <CardDescription>Customers pay your UPI ID directly, or scan your UPI QR code.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="upiId">UPI ID</Label>
                  <Input id="upiId" placeholder="yourshop@upi" aria-invalid={Boolean(errors.upiId)} {...register('upiId')} />
                  <FieldError message={errors.upiId?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="upiName">UPI account name</Label>
                  <Input id="upiName" placeholder="Shop or owner name" {...register('upiName')} />
                </div>
                <div>
                  <Label className="mb-2 block">UPI QR code</Label>
                  <ImageUploader
                    value={upiQr}
                    onChange={setUpiQr}
                    max={1}
                    label="Upload UPI QR"
                    hint="PNG or JPEG from your UPI app, up to 5 MB"
                    previewClassName="h-28 bg-white object-contain"
                  />
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    Customers see this QR on your storefront and on unpaid orders. Remove it to use the QR built from your UPI ID and order total.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="minOrderAmount">Minimum order (₹)</Label>
                  <Input id="minOrderAmount" inputMode="decimal" {...register('minOrderAmount')} />
                  <FieldError message={errors.minOrderAmount?.message} />
                  <p className="text-[11px] text-muted-foreground">Use 0 for no minimum order.</p>
                </div>
                <div className="space-y-2.5 rounded-lg border bg-muted/30 p-3">
                  <label className="flex items-center gap-2.5 text-sm">
                    <input type="checkbox" className="h-4 w-4 rounded border-input accent-[hsl(var(--primary))]" {...register('pickupEnabled')} />
                    Customers can pick up from the shop
                  </label>
                  <label className="flex items-center gap-2.5 text-sm">
                    <input type="checkbox" className="h-4 w-4 rounded border-input accent-[hsl(var(--primary))]" {...register('deliveryEnabled')} />
                    I deliver locally
                  </label>
                  {!pickupEnabled && !deliveryEnabled ? (
                    <p className="text-[13px] font-medium text-destructive">Enable pickup, delivery, or both.</p>
                  ) : null}
                  {deliveryEnabled ? (
                    <div className="space-y-2.5 border-t pt-3">
                      <p className="text-sm font-medium">Delivery charge</p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className={cn('flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm', !deliveryPaid && 'border-primary bg-primary/5 font-medium text-primary')}>
                          <input type="radio" className="h-4 w-4 accent-[hsl(var(--primary))]" value="free" checked={!deliveryPaid} onChange={() => setValue('deliveryPaid', false)} />
                          Free delivery
                        </label>
                        <label className={cn('flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm', deliveryPaid && 'border-primary bg-primary/5 font-medium text-primary')}>
                          <input type="radio" className="h-4 w-4 accent-[hsl(var(--primary))]" value="paid" checked={deliveryPaid} onChange={() => setValue('deliveryPaid', true)} />
                          Charge a delivery fee
                        </label>
                      </div>
                      {deliveryPaid ? (
                        <div className="space-y-2">
                          <Label htmlFor="deliveryFee">Delivery fee (₹)</Label>
                          <Input id="deliveryFee" inputMode="decimal" placeholder="For example 49" aria-invalid={Boolean(errors.deliveryFee)} {...register('deliveryFee')} />
                          <FieldError message={errors.deliveryFee?.message} />
                        </div>
                      ) : (
                        <p className="text-[11px] text-muted-foreground">Customers pay no delivery fee. Pickup orders are always free.</p>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">Delivery is off. Turn on “I deliver locally” to set a delivery charge.</p>
                  )}
                </div>
              </CardContent>
            </Card>

            <div className="sticky bottom-4">
              <Button
                type="submit"
                size="lg"
                className="w-full"
                isLoading={isSubmitting}
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {shop ? 'Save shop details' : 'Submit shop for approval'}
              </Button>
            </div>
          </div>
        </div>
      </form>
    </>
  );
}

