import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, BadgeCheck, CalendarClock, Clock, MapPin, Navigation, Phone, Stethoscope } from 'lucide-react';
import { FavoriteButton } from '@/components/favorite-button';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { usePageMeta } from '@/lib/seo';
import { directionsUrl, openStatus } from '@/lib/shop-hours';
import { formatMoney } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';
import type { Booking, PublicClinicDetail, PublicClinicSlot } from '@/types/api';

const dayLabel = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
const timeLabel = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

function groupByDay(slots: PublicClinicSlot[]) {
  const groups = new Map<string, { label: string; slots: PublicClinicSlot[] }>();
  for (const slot of slots) {
    const date = new Date(slot.startsAt);
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    if (!groups.has(key)) groups.set(key, { label: dayLabel(slot.startsAt), slots: [] });
    groups.get(key)!.slots.push(slot);
  }
  return [...groups.values()];
}

export function ClinicDetailPage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const [slotId, setSlotId] = useState<string | null>(null);
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!user) return;
    setPatientName((current) => current || user.fullName);
    setPatientPhone((current) => current || user.phone || '');
  }, [user]);

  const query = useQuery({
    queryKey: ['clinic', slug],
    queryFn: () => api.get<PublicClinicDetail>(`/clinics/${encodeURIComponent(slug)}?days=14`),
    enabled: Boolean(slug),
  });

  const loadedClinic = query.data?.clinic;
  usePageMeta(
    loadedClinic
      ? {
          title: `${loadedClinic.name}${loadedClinic.city ? ` in ${loadedClinic.city}` : ''} | DukaanHub`,
          description:
            loadedClinic.description?.trim() ||
            `${loadedClinic.name}${loadedClinic.profile?.doctorName ? ` · ${loadedClinic.profile.doctorName}` : ''}${loadedClinic.profile?.specialty ? ` (${loadedClinic.profile.specialty})` : ''}. View clinic details and book an appointment on DukaanHub.`,
          path: `/store/${encodeURIComponent(loadedClinic.slug)}`,
          image: loadedClinic.bannerUrl ?? loadedClinic.logoUrl,
        }
      : null,
  );

  const book = useMutation({
    mutationFn: () =>
      api.post<Booking>('/bookings', {
        slotId,
        patientName: patientName.trim(),
        patientPhone: patientPhone.trim(),
        reason: reason.trim() || null,
      }),
    onSuccess: (booking) => {
      toast.success(`Appointment requested · ${booking.bookingNumber}`);
      setSlotId(null);
      void queryClient.invalidateQueries({ queryKey: ['clinic', slug] });
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
      navigate('/bookings');
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'The slot could not be reserved');
      void queryClient.invalidateQueries({ queryKey: ['clinic', slug] });
    },
  });

  const groups = useMemo(() => groupByDay(query.data?.slots ?? []), [query.data?.slots]);

  if (query.isLoading) {
    return (
      <div className="container py-16" aria-hidden="true">
        <div className="h-56 animate-pulse rounded-xl border bg-muted/40" />
        <div className="mt-6 h-64 animate-pulse rounded-xl border bg-muted/40" />
      </div>
    );
  }

  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="container py-16">
        {notFound ? (
          <EmptyState
            icon={Stethoscope}
            title="This clinic is not available"
            description="The clinic does not exist or it is waiting for platform approval."
            action={
              <Button asChild variant="outline">
                <Link to="/clinics">Browse clinics</Link>
              </Button>
            }
          />
        ) : (
          <ErrorState message="The clinic page could not be loaded." onRetry={() => void query.refetch()} />
        )}
      </div>
    );
  }

  const data = query.data;
  if (!data) return null;
  const { clinic, isAcceptingBookings, slots } = data;
  const profile = clinic.profile;
  const status = openStatus(clinic.openingHours);
  const directions = directionsUrl({
    name: clinic.name,
    address: [clinic.addressLine1, clinic.addressLine2, clinic.city, clinic.state, clinic.postalCode],
    latitude: clinic.latitude,
    longitude: clinic.longitude,
  });

  const submit = () => {
    if (!slotId) {
      toast.error('Pick a time slot first');
      return;
    }
    if (patientName.trim().length < 2) {
      toast.error('Enter the patient name');
      return;
    }
    if (patientPhone.trim().length < 7) {
      toast.error('Enter a phone number for the clinic');
      return;
    }
    book.mutate();
  };

  return (
    <div className="container py-8 sm:py-10">
      <Link to="/clinics" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to clinics
      </Link>

      <div className="mt-4 grid gap-6 lg:grid-cols-[1.3fr_1fr] lg:items-start">
        <div className="space-y-5">
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-start gap-4">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-primary/10 text-primary">
                  {clinic.logoUrl ? (
                    <img src={clinic.logoUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Stethoscope className="h-6 w-6" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0">
                  <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
                    {profile?.doctorName ?? clinic.name}
                    {clinic.isVerified ? <BadgeCheck className="h-5 w-5 text-primary" aria-label="Verified clinic" /> : null}
                  </h1>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {profile?.qualification ? `${profile.qualification} · ` : ''}
                    {profile?.specialty ?? 'General consultation'}
                  </p>
                  <p className="mt-2 flex items-center gap-1.5 text-sm font-medium">
                    <Stethoscope className="h-4 w-4 text-primary" aria-hidden="true" />
                    {clinic.name}
                  </p>
                  <div className="mt-2">
                    <FavoriteButton shopId={clinic.id} />
                  </div>
                </div>
              </div>

              {profile?.bio ? <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{profile.bio}</p> : null}

              <div className="mt-5 grid gap-2 border-t pt-4 text-sm sm:grid-cols-2">
                <p className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    {[clinic.addressLine1, clinic.addressLine2].filter(Boolean).join(', ') || 'Address not added'}
                    <span className="block text-xs text-muted-foreground">
                      {[clinic.city, clinic.state, clinic.postalCode].filter(Boolean).join(', ')}
                    </span>
                  </span>
                </p>
                {clinic.phone ? (
                  <p className="flex items-center gap-2">
                    <Phone className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <a href={`tel:${clinic.phone}`} className="hover:underline">
                      {clinic.phone}
                    </a>
                  </p>
                ) : null}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                {status ? <Badge variant={status.open ? 'success' : 'secondary'}>{status.label}</Badge> : null}
                {directions ? (
                  <a href={directions} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                    <Navigation className="h-3.5 w-3.5" aria-hidden="true" /> Get directions
                  </a>
                ) : null}
                <Badge variant="secondary">{formatMoney(profile?.consultationFee ?? 0)} consultation</Badge>
                <Badge variant="secondary">{profile?.slotDurationMinutes ?? 15} min per slot</Badge>
                {isAcceptingBookings ? (
                  <Badge variant="success">Accepting bookings</Badge>
                ) : (
                  <Badge variant="warning">Not accepting bookings now</Badge>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-primary" aria-hidden="true" />
                Open time slots
              </CardTitle>
              <CardDescription>Pick a slot, then send your details. The clinic confirms the appointment.</CardDescription>
            </CardHeader>
            <CardContent>
              {!isAcceptingBookings ? (
                <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/[0.06] p-3 text-sm">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  This clinic has paused new bookings. Check back later.
                </div>
              ) : null}
              {slots.length === 0 ? (
                <EmptyState
                  icon={CalendarClock}
                  title="No open slots in the next 14 days"
                  description="The clinic has not published open slots yet. Call the clinic or check back soon."
                />
              ) : (
                <div className="space-y-5">
                  {groups.map((group) => (
                    <div key={group.label}>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.label}</p>
                      <div className="flex flex-wrap gap-2">
                        {group.slots.map((slot) => (
                          <button
                            key={slot.id}
                            type="button"
                            onClick={() => setSlotId(slot.id)}
                            aria-pressed={slotId === slot.id}
                            disabled={!isAcceptingBookings}
                            className={
                              slotId === slot.id
                                ? 'rounded-lg border border-primary bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground'
                                : 'rounded-lg border bg-card px-3 py-1.5 text-sm font-medium hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-50'
                            }
                          >
                            <Clock className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
                            {timeLabel(slot.startsAt)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="lg:sticky lg:top-24">
          <CardHeader>
            <CardTitle>Reserve a slot</CardTitle>
            <CardDescription>
              {slotId
                ? `Selected: ${dayLabel(slots.find((slot) => slot.id === slotId)?.startsAt ?? '')} at ${timeLabel(slots.find((slot) => slot.id === slotId)?.startsAt ?? '')}`
                : 'Choose an open slot on the left.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!user ? (
              <>
                <p className="text-sm text-muted-foreground">Sign in to reserve a slot. Your booking appears under My bookings.</p>
                <Button asChild className="w-full">
                  <Link to={`/login?redirect=${encodeURIComponent(`/clinics/${slug}`)}`}>Sign in to book</Link>
                </Button>
                <p className="text-center text-xs text-muted-foreground">
                  New to DukaanHub?{' '}
                  <Link to="/register" className="font-medium text-primary hover:underline">
                    Create an account
                  </Link>
                </p>
              </>
            ) : (
              <form
                className="space-y-3"
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  submit();
                }}
              >
                <div className="space-y-2">
                  <Label htmlFor="patientName">Patient name</Label>
                  <Input id="patientName" value={patientName} onChange={(event) => setPatientName(event.target.value)} maxLength={120} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="patientPhone">Phone number</Label>
                  <Input id="patientPhone" type="tel" value={patientPhone} onChange={(event) => setPatientPhone(event.target.value)} maxLength={20} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="reason">Reason for visit (optional)</Label>
                  <textarea
                    id="reason"
                    rows={3}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    maxLength={500}
                    placeholder="For example: fever for two days"
                    className="flex w-full rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
                <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                  Pay {formatMoney(profile?.consultationFee ?? 0)} at the clinic. DukaanHub does not take the fee online.
                </p>
                <Button type="submit" className="w-full" disabled={!slotId || !isAcceptingBookings} isLoading={book.isPending}>
                  Reserve slot
                </Button>
                <p className="text-center text-xs text-muted-foreground">
                  <Link to="/bookings" className="font-medium text-primary hover:underline">
                    My bookings
                  </Link>
                </p>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
