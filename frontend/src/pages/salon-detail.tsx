import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, BadgeCheck, CalendarClock, Check, Clock, MapPin, Navigation, Phone, Scissors } from 'lucide-react';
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
import { cn, formatMoney } from '@/lib/utils';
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

function minutesLabel(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

export function SalonDetailPage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const [slotId, setSlotId] = useState<string | null>(null);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!user) return;
    setPatientName((current) => current || user.fullName);
    setPatientPhone((current) => current || user.phone || '');
  }, [user]);

  const query = useQuery({
    queryKey: ['salon', slug],
    queryFn: () => api.get<PublicClinicDetail>(`/salons/${encodeURIComponent(slug)}?days=14`),
    enabled: Boolean(slug),
  });

  const loadedSalon = query.data?.clinic;
  usePageMeta(
    loadedSalon
      ? {
          title: `${loadedSalon.name}${loadedSalon.city ? ` in ${loadedSalon.city}` : ''} | DukaanHub`,
          description:
            loadedSalon.description?.trim() ||
            `${loadedSalon.name}${loadedSalon.profile?.doctorName ? ` · ${loadedSalon.profile.doctorName}` : ''}${loadedSalon.profile?.specialty ? ` (${loadedSalon.profile.specialty})` : ''}. View services, prices and book an appointment on DukaanHub.`,
          path: `/salons/${encodeURIComponent(loadedSalon.slug)}`,
          image: loadedSalon.bannerUrl ?? loadedSalon.logoUrl,
        }
      : null,
  );

  const services = useMemo(() => query.data?.services ?? [], [query.data?.services]);
  const chosenServices = services.filter((service) => selectedServiceIds.includes(service.id));
  const totalFee = chosenServices.reduce((sum, service) => sum + service.price, 0);
  const totalMinutes = chosenServices.reduce((sum, service) => sum + service.durationMinutes, 0);

  const book = useMutation({
    mutationFn: () =>
      api.post<Booking>('/bookings', {
        slotId,
        patientName: patientName.trim(),
        patientPhone: patientPhone.trim(),
        reason: note.trim() || null,
        serviceIds: selectedServiceIds,
      }),
    onSuccess: (booking) => {
      toast.success(`Appointment requested · ${booking.bookingNumber}`);
      setSlotId(null);
      setSelectedServiceIds([]);
      void queryClient.invalidateQueries({ queryKey: ['salon', slug] });
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
      navigate('/bookings');
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'The slot could not be reserved');
      void queryClient.invalidateQueries({ queryKey: ['salon', slug] });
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
            icon={Scissors}
            title="This salon is not available"
            description="The salon does not exist or it is waiting for platform approval."
            action={
              <Button asChild variant="outline">
                <Link to="/salons">Browse salons</Link>
              </Button>
            }
          />
        ) : (
          <ErrorState message="The salon page could not be loaded." onRetry={() => void query.refetch()} />
        )}
      </div>
    );
  }

  const data = query.data;
  if (!data) return null;
  const { clinic: salon, isAcceptingBookings, slots } = data;
  const profile = salon.profile;
  const status = openStatus(salon.openingHours);
  const directions = directionsUrl({
    name: salon.name,
    address: [salon.addressLine1, salon.addressLine2, salon.city, salon.state, salon.postalCode],
    latitude: salon.latitude,
    longitude: salon.longitude,
  });
  const payByUpi = profile?.paymentMode === 'UPI_PROOF';

  const toggleService = (serviceId: string) => {
    setSelectedServiceIds((current) =>
      current.includes(serviceId) ? current.filter((id) => id !== serviceId) : [...current, serviceId],
    );
  };

  const submit = () => {
    if (!slotId) {
      toast.error('Pick a time slot first');
      return;
    }
    if (selectedServiceIds.length === 0) {
      toast.error('Pick at least one service');
      return;
    }
    if (patientName.trim().length < 2) {
      toast.error('Enter your name');
      return;
    }
    if (patientPhone.trim().length < 7) {
      toast.error('Enter a phone number for the salon');
      return;
    }
    book.mutate();
  };

  return (
    <div className="container py-8 sm:py-10">
      <Link to="/salons" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to salons
      </Link>

      <div className="mt-4 grid gap-6 lg:grid-cols-[1.3fr_1fr] lg:items-start">
        <div className="space-y-5">
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-start gap-4">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-primary/10 text-primary">
                  {salon.logoUrl ? (
                    <img src={salon.logoUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Scissors className="h-6 w-6" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0">
                  <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
                    {profile?.doctorName ?? salon.name}
                    {salon.isVerified ? <BadgeCheck className="h-5 w-5 text-primary" aria-label="Verified salon" /> : null}
                  </h1>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {profile?.qualification ? `${profile.qualification} · ` : ''}
                    {profile?.specialty ?? 'Salon'}
                  </p>
                  <p className="mt-2 flex items-center gap-1.5 text-sm font-medium">
                    <Scissors className="h-4 w-4 text-primary" aria-hidden="true" />
                    {salon.name}
                  </p>
                  <div className="mt-2">
                    <FavoriteButton shopId={salon.id} />
                  </div>
                </div>
              </div>

              {profile?.bio ? <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{profile.bio}</p> : null}

              <div className="mt-5 grid gap-2 border-t pt-4 text-sm sm:grid-cols-2">
                <p className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    {[salon.addressLine1, salon.addressLine2].filter(Boolean).join(', ') || 'Address not added'}
                    <span className="block text-xs text-muted-foreground">
                      {[salon.city, salon.state, salon.postalCode].filter(Boolean).join(', ')}
                    </span>
                  </span>
                </p>
                {salon.phone ? (
                  <p className="flex items-center gap-2">
                    <Phone className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <a href={`tel:${salon.phone}`} className="hover:underline">
                      {salon.phone}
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
                <Badge variant="secondary">{profile?.slotDurationMinutes ?? 30} min per slot</Badge>
                {payByUpi ? <Badge variant="outline">UPI payment first</Badge> : <Badge variant="outline">Pay at the salon</Badge>}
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
                <Scissors className="h-4 w-4 text-primary" aria-hidden="true" />
                Services
              </CardTitle>
              <CardDescription>Pick one or more services for this visit. The total is the sum of their prices.</CardDescription>
            </CardHeader>
            <CardContent>
              {services.length === 0 ? (
                <EmptyState
                  icon={Scissors}
                  title="No services added yet"
                  description="The salon has not published its service list. Call the salon or check back soon."
                />
              ) : (
                <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Services">
                  {services.map((service) => {
                    const active = selectedServiceIds.includes(service.id);
                    return (
                      <button
                        key={service.id}
                        type="button"
                        role="checkbox"
                        aria-checked={active}
                        onClick={() => toggleService(service.id)}
                        disabled={!isAcceptingBookings}
                        className={cn(
                          'flex items-start justify-between gap-3 rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                          active ? 'border-primary bg-primary/[0.06]' : 'bg-card hover:border-primary',
                        )}
                      >
                        <span className="min-w-0">
                          <span className="flex items-center gap-2 text-sm font-medium">
                            <span
                              className={cn(
                                'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                                active ? 'border-primary bg-primary text-primary-foreground' : 'border-input',
                              )}
                            >
                              {active ? <Check className="h-3 w-3" aria-hidden="true" /> : null}
                            </span>
                            {service.name}
                          </span>
                          <span className="mt-1 block pl-6 text-xs text-muted-foreground">{minutesLabel(service.durationMinutes)}</span>
                        </span>
                        <span className="shrink-0 text-sm font-semibold">{formatMoney(service.price)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-primary" aria-hidden="true" />
                Open time slots
              </CardTitle>
              <CardDescription>Pick a slot, choose your services, then send your details. The salon confirms the appointment.</CardDescription>
            </CardHeader>
            <CardContent>
              {!isAcceptingBookings ? (
                <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/[0.06] p-3 text-sm">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  This salon has paused new bookings. Check back later.
                </div>
              ) : null}
              {slots.length === 0 ? (
                <EmptyState
                  icon={CalendarClock}
                  title="No open slots in the next 14 days"
                  description="The salon has not published open slots yet. Call the salon or check back soon."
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
                : 'Choose an open slot and your services.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {chosenServices.length > 0 ? (
              <div className="space-y-1 rounded-lg border bg-muted/30 p-3 text-sm">
                {chosenServices.map((service) => (
                  <p key={service.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate">{service.name}</span>
                    <span className="shrink-0 font-medium">{formatMoney(service.price)}</span>
                  </p>
                ))}
                <div className="flex items-center justify-between gap-2 border-t pt-2 font-semibold">
                  <span>Total · {minutesLabel(totalMinutes)}</span>
                  <span>{formatMoney(totalFee)}</span>
                </div>
              </div>
            ) : (
              <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">Pick at least one service on the left.</p>
            )}

            {!user ? (
              <>
                <p className="text-sm text-muted-foreground">Sign in to reserve a slot. Your booking appears under My bookings.</p>
                <Button asChild className="w-full">
                  <Link to={`/login?redirect=${encodeURIComponent(`/salons/${slug}`)}`}>Sign in to book</Link>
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
                  <Label htmlFor="patientName">Your name</Label>
                  <Input id="patientName" value={patientName} onChange={(event) => setPatientName(event.target.value)} maxLength={120} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="patientPhone">Phone number</Label>
                  <Input id="patientPhone" type="tel" value={patientPhone} onChange={(event) => setPatientPhone(event.target.value)} maxLength={20} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="reason">Note for the salon (optional)</Label>
                  <textarea
                    id="reason"
                    rows={3}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={500}
                    placeholder="For example: prefer a short haircut"
                    className="flex w-full rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
                <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                  {payByUpi
                    ? `This salon asks for UPI payment first. After you book, pay ${formatMoney(totalFee)}${salon.upiId ? ` to ${salon.upiId}` : ''} and upload the screenshot in My bookings. The salon confirms after it checks the payment.`
                    : `Pay ${formatMoney(totalFee)} at the salon. DukaanHub does not take the money online.`}
                </p>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={!slotId || selectedServiceIds.length === 0 || !isAcceptingBookings}
                  isLoading={book.isPending}
                >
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
