import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { BadgeCheck, LogOut, Mail, MailWarning, MapPin, Phone, Plus, Save, ShieldCheck, Store, Trash2, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label, FieldError } from '@/components/ui/label';
import { CardSkeleton, ErrorState } from '@/components/ui/states';
import { ApiError, api, authApi } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';
import type { PublicUser, SavedAddress } from '@/types/api';

const schema = z.object({
  fullName: z.string().trim().min(2, 'Enter your name').max(120),
  phone: z
    .string()
    .trim()
    .refine((value) => value === '' || /^[0-9+\-\s]{7,20}$/.test(value), 'Enter a valid phone number'),
});

type FormValues = z.infer<typeof schema>;

const roleLabels: Record<string, string> = {
  CUSTOMER: 'Customer',
  SHOP_OWNER: 'Shop owner',
  STAFF: 'Shop staff',
  SUPER_ADMIN: 'Super admin',
};

export function AccountPage() {
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const logout = useAuthStore((state) => state.logout);
  const queryClient = useQueryClient();
  const [confirmingLogoutAll, setConfirmingLogoutAll] = useState(false);
  const [isEndingSessions, setIsEndingSessions] = useState(false);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressForm, setAddressForm] = useState({ label: 'Home', recipientName: '', phone: '', line1: '', line2: '', city: '', state: '', postalCode: '', isDefault: false });

  const addressesQuery = useQuery({ queryKey: ['addresses'], queryFn: () => api.get<SavedAddress[]>('/addresses') });
  const resendVerification = useMutation({
    mutationFn: () => authApi.sendVerification(),
    onSuccess: (result) => {
      toast.success(result.alreadyVerified ? 'Your email is already verified' : 'Verification email sent. Check your inbox.');
      void queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'Could not send the email'),
  });
  const saveAddress = useMutation({
    mutationFn: () => api.post<SavedAddress>('/addresses', { ...addressForm, line2: addressForm.line2 || null }),
    onSuccess: () => {
      toast.success('Address saved');
      setShowAddressForm(false);
      setAddressForm({ label: 'Home', recipientName: '', phone: '', line1: '', line2: '', city: '', state: '', postalCode: '', isDefault: false });
      void queryClient.invalidateQueries({ queryKey: ['addresses'] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'Could not save the address'),
  });
  const removeAddress = useMutation({
    mutationFn: (id: string) => api.delete(`/addresses/${id}`),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['addresses'] }),
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'Could not remove the address'),
  });
  const defaultAddress = useMutation({
    mutationFn: (id: string) => api.patch(`/addresses/${id}`, { isDefault: true }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['addresses'] }),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['me'],
    queryFn: () => api.get<PublicUser>('/auth/me'),
  });

  const profile = data ?? user;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { fullName: profile?.fullName ?? '', phone: profile?.phone ?? '' },
  });

  useEffect(() => {
    if (profile) reset({ fullName: profile.fullName, phone: profile.phone ?? '' });
  }, [profile, reset]);

  const onSubmit = async (values: FormValues) => {
    try {
      const updated = await authApi.updateProfile({
        fullName: values.fullName,
        phone: values.phone ? values.phone : null,
      });
      setUser(updated);
      void queryClient.invalidateQueries({ queryKey: ['me'] });
      reset({ fullName: updated.fullName, phone: updated.phone ?? '' });
      toast.success('Profile updated');
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not save your profile');
    }
  };

  const endAllSessions = async () => {
    setIsEndingSessions(true);
    try {
      await api.post('/auth/logout-all');
      toast.success('Signed out on all devices');
      await logout();
    } catch {
      toast.error('Could not sign out all sessions');
    } finally {
      setIsEndingSessions(false);
      setConfirmingLogoutAll(false);
    }
  };

  return (
    <>
      <PageHeading
        eyebrow="Account"
        title={profile ? `Hello, ${profile.fullName.split(' ')[0]}` : 'My account'}
        description="Your personal details, roles and security settings."
      />

      {isError ? (
        <ErrorState message="Your profile could not be refreshed." onRetry={() => void refetch()} />
      ) : null}

      {profile && !profile.emailVerifiedAt ? (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-warning/30 bg-warning/[0.06] p-4 text-sm">
          <MailWarning className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <p className="min-w-0 flex-1">Verify your email address so account and order messages reach you.</p>
          <Button size="sm" variant="outline" isLoading={resendVerification.isPending} onClick={() => resendVerification.mutate()}>
            Send verification email
          </Button>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Profile details</CardTitle>
            <CardDescription>This name and phone number appear on your orders.</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading && !profile ? (
              <div className="space-y-3">
                <div className="h-10 animate-pulse rounded-lg bg-muted" />
                <div className="h-10 animate-pulse rounded-lg bg-muted" />
              </div>
            ) : (
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
                <div className="space-y-2">
                  <Label htmlFor="fullName">Full name</Label>
                  <Input id="fullName" aria-invalid={Boolean(errors.fullName)} {...register('fullName')} />
                  <FieldError message={errors.fullName?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone number</Label>
                  <Input
                    id="phone"
                    type="tel"
                    placeholder="+91 98765 43210"
                    aria-invalid={Boolean(errors.phone)}
                    {...register('phone')}
                  />
                  <FieldError message={errors.phone?.message} />
                </div>
                <div className="space-y-2">
                  <Label>Email address</Label>
                  <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
                    <Mail className="h-4 w-4" aria-hidden="true" />
                    {profile?.email ?? '—'}
                  </div>
                  <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    {profile?.emailVerifiedAt ? (
                      <><BadgeCheck className="h-3.5 w-3.5 text-success" aria-hidden="true" /> Verified</>
                    ) : (
                      'Not verified yet'
                    )}
                    {' · '}Email changes need support verification.
                  </p>
                </div>
                <div className="flex items-center gap-3 pt-1">
                  <Button type="submit" isLoading={isSubmitting} disabled={!isDirty}>
                    <Save className="h-4 w-4" aria-hidden="true" />
                    Save changes
                  </Button>
                  <span className="text-xs text-muted-foreground">Joined {formatDate(profile?.createdAt)}</span>
                </div>
              </form>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserRound className="h-4 w-4 text-primary" aria-hidden="true" />
                Access and roles
              </CardTitle>
              <CardDescription>Roles decide which dashboards you can open.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {(profile?.roles ?? []).map((role) => (
                  <Badge key={role} variant={role === 'SUPER_ADMIN' ? 'warning' : 'default'}>
                    {roleLabels[role] ?? role}
                  </Badge>
                ))}
              </div>
              <div className="space-y-2 border-t pt-4 text-sm">
                {(profile?.roles ?? []).includes('SHOP_OWNER') ? (
                  <Link to="/dashboard" className="flex items-center gap-2 text-primary hover:underline">
                    <Store className="h-4 w-4" aria-hidden="true" />
                    Open shop dashboard
                  </Link>
                ) : null}
                {(profile?.roles ?? []).includes('SUPER_ADMIN') ? (
                  <Link to="/admin" className="flex items-center gap-2 text-primary hover:underline">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    Open admin console
                  </Link>
                ) : null}
                <p className="flex items-center gap-2 text-muted-foreground">
                  <Phone className="h-4 w-4" aria-hidden="true" />
                  {profile?.phone ?? 'No phone number added'}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Security</CardTitle>
              <CardDescription>Sessions stay signed in for 30 days unless you end them.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button variant="outline" className="w-full justify-start" onClick={() => void logout()}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out on this device
              </Button>
              {confirmingLogoutAll ? (
                <div className="rounded-lg border border-destructive/25 bg-destructive/5 p-3">
                  <p className="text-sm font-medium text-destructive">Sign out everywhere?</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    All active sessions will end. You will need to sign in again.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="destructive" isLoading={isEndingSessions} onClick={() => void endAllSessions()}>
                      Yes, sign out all
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmingLogoutAll(false)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  variant="ghost"
                  className="w-full justify-start text-destructive hover:bg-destructive/10"
                  onClick={() => setConfirmingLogoutAll(true)}
                >
                  Sign out on all devices
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="mt-5">
        <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-primary" aria-hidden="true" /> Saved addresses
            </CardTitle>
            <CardDescription>Pick a saved address at checkout for delivery orders.</CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={() => setShowAddressForm((open) => !open)}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add address
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {showAddressForm ? (
            <div className="grid gap-3 rounded-lg border bg-muted/30 p-4 sm:grid-cols-2">
              {([
                ['label', 'Label (Home, Work)'],
                ['recipientName', 'Name'],
                ['phone', 'Phone'],
                ['line1', 'Address'],
                ['line2', 'Landmark (optional)'],
                ['city', 'City'],
                ['state', 'State'],
                ['postalCode', 'Postal code'],
              ] as const).map(([key, label]) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={`addr-${key}`}>{label}</Label>
                  <Input id={`addr-${key}`} value={addressForm[key]} onChange={(event) => setAddressForm((current) => ({ ...current, [key]: event.target.value }))} />
                </div>
              ))}
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <input type="checkbox" className="h-4 w-4 rounded border-input accent-[hsl(var(--primary))]" checked={addressForm.isDefault} onChange={(event) => setAddressForm((current) => ({ ...current, isDefault: event.target.checked }))} />
                Use as my default address
              </label>
              <div className="sm:col-span-2">
                <Button isLoading={saveAddress.isPending} onClick={() => saveAddress.mutate()}>Save address</Button>
              </div>
            </div>
          ) : null}
          {addressesQuery.isLoading ? (
            <div className="h-16 animate-pulse rounded-lg bg-muted" aria-hidden="true" />
          ) : (addressesQuery.data?.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">No saved addresses yet.</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {addressesQuery.data?.map((address) => (
                <li key={address.id} className="flex flex-wrap items-start gap-3 p-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{address.label}{address.isDefault ? ' · Default' : ''}</p>
                    <p className="text-xs text-muted-foreground">{address.recipientName} · {address.phone}</p>
                    <p className="text-xs text-muted-foreground">{[address.line1, address.line2, address.city, address.state, address.postalCode].filter(Boolean).join(', ')}</p>
                  </div>
                  {!address.isDefault ? (
                    <Button size="sm" variant="ghost" onClick={() => defaultAddress.mutate(address.id)}>Make default</Button>
                  ) : null}
                  <Button size="sm" variant="ghost" aria-label={`Remove ${address.label} address`} onClick={() => removeAddress.mutate(address.id)}>
                    <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {isLoading && !profile ? <div className="mt-5"><CardSkeleton rows={2} /></div> : null}
    </>
  );
}
