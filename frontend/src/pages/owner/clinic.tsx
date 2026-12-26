import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  CalendarPlus,
  Check,
  Clock,
  Plus,
  Power,
  Scissors,
  Stethoscope,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { cn, formatMoney } from '@/lib/utils';
import type {
  Booking,
  BookingPaymentMode,
  BookingPaymentStatus,
  BookingStatus,
  OwnerBookingService,
  OwnerClinicSlot,
  PublicClinic,
} from '@/types/api';

const WEEKDAYS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
];

const bookingVariant: Record<BookingStatus, 'success' | 'warning' | 'destructive' | 'secondary' | 'default'> = {
  PENDING: 'warning',
  CONFIRMED: 'success',
  COMPLETED: 'default',
  CANCELLED: 'secondary',
  REJECTED: 'destructive',
  NO_SHOW: 'secondary',
};

const bookingLabel: Record<BookingStatus, string> = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  REJECTED: 'Declined',
  NO_SHOW: 'No-show',
};

const slotVariant: Record<OwnerClinicSlot['status'], 'success' | 'warning' | 'secondary'> = {
  OPEN: 'success',
  BOOKED: 'warning',
  BLOCKED: 'secondary',
};

const paymentVariant: Record<BookingPaymentStatus, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  UNPAID: 'secondary',
  VERIFICATION_PENDING: 'warning',
  PAID: 'success',
  REJECTED: 'destructive',
  REFUNDED: 'secondary',
};

const paymentLabel: Record<BookingPaymentStatus, string> = {
  UNPAID: 'Not paid',
  VERIFICATION_PENDING: 'Proof to check',
  PAID: 'Paid',
  REJECTED: 'Proof rejected',
  REFUNDED: 'Refunded',
};

function dateInput(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatWhen(iso: string) {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));
}

type SlotPage = { items: OwnerClinicSlot[]; pagination: { page: number; perPage: number; total: number; totalPages: number } };
type BookingPage = { items: Booking[]; pagination: { page: number; perPage: number; total: number; totalPages: number } };

export function OwnerClinicPage({ kind = 'CLINIC' }: { kind?: 'CLINIC' | 'SALON' }) {
  const queryClient = useQueryClient();
  const isSalon = kind === 'SALON';
  const KindIcon = isSalon ? Scissors : Stethoscope;
  const business = isSalon ? 'salon' : 'clinic';
  const Business = isSalon ? 'Salon' : 'Clinic';
  const person = isSalon ? 'customer' : 'patient';
  const today = dateInput(new Date());
  const inThirtyDays = dateInput(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));

  const [doctorName, setDoctorName] = useState('');
  const [qualification, setQualification] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [consultationFee, setConsultationFee] = useState('0');
  const [slotDuration, setSlotDuration] = useState('15');
  const [bio, setBio] = useState('');
  const [isAccepting, setIsAccepting] = useState(true);
  const [paymentMode, setPaymentMode] = useState<BookingPaymentMode>('PAY_AT_VENUE');
  const [upiId, setUpiId] = useState('');

  const [serviceName, setServiceName] = useState('');
  const [servicePrice, setServicePrice] = useState('');
  const [serviceMinutes, setServiceMinutes] = useState('30');
  const [toDeleteService, setToDeleteService] = useState<OwnerBookingService | null>(null);
  const [paymentAction, setPaymentAction] = useState<{ booking: Booking; mode: 'verify' | 'reject' } | null>(null);
  const [paymentReason, setPaymentReason] = useState('');

  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(inThirtyDays);
  const [singleWhen, setSingleWhen] = useState('');
  const [singleNote, setSingleNote] = useState('');
  const [genFrom, setGenFrom] = useState(today);
  const [genTo, setGenTo] = useState(inThirtyDays);
  const [genWeekdays, setGenWeekdays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [genStart, setGenStart] = useState('10:00');
  const [genEnd, setGenEnd] = useState('13:00');
  const [genDuration, setGenDuration] = useState('15');
  const [genBreak, setGenBreak] = useState('0');

  const [toDeleteSlot, setToDeleteSlot] = useState<OwnerClinicSlot | null>(null);
  const [bookingAction, setBookingAction] = useState<{ booking: Booking; status: BookingStatus } | null>(null);
  const [bookingReason, setBookingReason] = useState('');

  const clinicQuery = useQuery({
    queryKey: ['owner-clinic'],
    queryFn: () => api.get<PublicClinic>('/owner/clinic'),
    retry: false,
  });

  const clinic = clinicQuery.data;

  useEffect(() => {
    if (!clinic) return;
    const profile = clinic.profile;
    setDoctorName(profile?.doctorName ?? '');
    setQualification(profile?.qualification ?? '');
    setSpecialty(profile?.specialty ?? '');
    setRegistrationNumber(profile?.registrationNumber ?? '');
    setConsultationFee(String(profile?.consultationFee ?? 0));
    setSlotDuration(String(profile?.slotDurationMinutes ?? 15));
    setBio(profile?.bio ?? '');
    setIsAccepting(profile?.isAcceptingBookings ?? true);
    setPaymentMode(profile?.paymentMode ?? 'PAY_AT_VENUE');
    setUpiId(clinic.upiId ?? '');
  }, [clinic]);

  const slotsQuery = useQuery({
    queryKey: ['owner-clinic-slots', from, to],
    queryFn: () => api.get<SlotPage>(`/owner/clinic/slots?from=${from}&to=${to}&perPage=100`),
    enabled: Boolean(clinic),
  });

  const bookingsQuery = useQuery({
    queryKey: ['owner-clinic-bookings'],
    queryFn: () => api.get<BookingPage>('/owner/clinic/bookings?perPage=50'),
    enabled: Boolean(clinic),
  });

  const servicesQuery = useQuery({
    queryKey: ['owner-clinic-services'],
    queryFn: () => api.get<OwnerBookingService[]>('/owner/clinic/services'),
    enabled: Boolean(clinic) && isSalon,
  });

  const refreshSlots = () => {
    void queryClient.invalidateQueries({ queryKey: ['owner-clinic-slots'] });
    if (clinic?.slug) void queryClient.invalidateQueries({ queryKey: ['clinic', clinic.slug] });
  };
  const refreshBookings = () => {
    void queryClient.invalidateQueries({ queryKey: ['owner-clinic-bookings'] });
    refreshSlots();
  };

  const saveProfile = useMutation({
    mutationFn: () =>
      api.put<PublicClinic>('/owner/clinic', {
        doctorName: doctorName.trim(),
        qualification: qualification.trim() || null,
        specialty: specialty.trim(),
        registrationNumber: isSalon ? null : registrationNumber.trim() || null,
        bio: bio.trim() || null,
        consultationFee: Number(consultationFee),
        slotDurationMinutes: Number(slotDuration),
        isAcceptingBookings: isAccepting,
        ...(isSalon ? { paymentMode, upiId: upiId.trim() || null, upiName: clinic?.name } : {}),
      }),
    onSuccess: () => {
      toast.success(`${Business} profile saved`);
      void queryClient.invalidateQueries({ queryKey: ['owner-clinic'] });
      if (clinic?.slug) {
        void queryClient.invalidateQueries({ queryKey: ['clinic', clinic.slug] });
        void queryClient.invalidateQueries({ queryKey: ['salon', clinic.slug] });
      }
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : `The ${business} profile could not be saved`),
  });

  const generateSlots = useMutation({
    mutationFn: () =>
      api.post<{ created: number; skipped: number }>('/owner/clinic/slots/generate', {
        fromDate: genFrom,
        toDate: genTo,
        weekdays: genWeekdays,
        startTime: genStart,
        endTime: genEnd,
        slotDurationMinutes: Number(genDuration),
        breakMinutes: Number(genBreak),
        timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
      }),
    onSuccess: (result) => {
      toast.success(`Created ${result.created} slot${result.created === 1 ? '' : 's'}. Skipped ${result.skipped}.`);
      refreshSlots();
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The slots could not be generated'),
  });

  const createSlot = useMutation({
    mutationFn: () =>
      api.post<OwnerClinicSlot>('/owner/clinic/slots', {
        startsAt: new Date(singleWhen).toISOString(),
        note: singleNote.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Slot added');
      setSingleWhen('');
      setSingleNote('');
      refreshSlots();
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The slot could not be added'),
  });

  const changeSlotStatus = useMutation({
    mutationFn: ({ slotId, status }: { slotId: string; status: 'OPEN' | 'BLOCKED' }) =>
      api.patch<OwnerClinicSlot>(`/owner/clinic/slots/${slotId}`, { status }),
    onSuccess: () => refreshSlots(),
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The slot could not be updated'),
  });

  const deleteSlot = useMutation({
    mutationFn: (slotId: string) => api.delete<{ deleted: boolean }>(`/owner/clinic/slots/${slotId}`),
    onSuccess: () => {
      toast.success('Slot removed');
      setToDeleteSlot(null);
      refreshSlots();
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The slot could not be removed'),
  });

  const updateBooking = useMutation({
    mutationFn: ({ booking, status, reason }: { booking: Booking; status: BookingStatus; reason?: string }) =>
      api.patch<Booking>(`/owner/clinic/bookings/${booking.id}/status`, {
        status,
        ...(reason ? { reason } : {}),
      }),
    onSuccess: () => {
      toast.success('Appointment updated');
      setBookingAction(null);
      setBookingReason('');
      refreshBookings();
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The appointment could not be updated'),
  });

  const runBookingAction = (booking: Booking, status: BookingStatus) => {
    if (status === 'CANCELLED' || status === 'REJECTED') {
      setBookingReason('');
      setBookingAction({ booking, status });
      return;
    }
    updateBooking.mutate({ booking, status });
  };

  const addService = useMutation({
    mutationFn: () =>
      api.post<OwnerBookingService>('/owner/clinic/services', {
        name: serviceName.trim(),
        price: Number(servicePrice),
        durationMinutes: Number(serviceMinutes),
      }),
    onSuccess: () => {
      toast.success('Service added');
      setServiceName('');
      setServicePrice('');
      setServiceMinutes(String(slotDuration || '30'));
      void queryClient.invalidateQueries({ queryKey: ['owner-clinic-services'] });
      if (clinic?.slug) void queryClient.invalidateQueries({ queryKey: ['salon', clinic.slug] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The service could not be added'),
  });

  const toggleService = useMutation({
    mutationFn: (service: OwnerBookingService) =>
      api.patch<OwnerBookingService>(`/owner/clinic/services/${service.id}`, { isActive: !service.isActive }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['owner-clinic-services'] });
      if (clinic?.slug) void queryClient.invalidateQueries({ queryKey: ['salon', clinic.slug] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The service could not be updated'),
  });

  const deleteService = useMutation({
    mutationFn: (serviceId: string) => api.delete<{ deleted: boolean }>(`/owner/clinic/services/${serviceId}`),
    onSuccess: () => {
      toast.success('Service removed');
      setToDeleteService(null);
      void queryClient.invalidateQueries({ queryKey: ['owner-clinic-services'] });
      if (clinic?.slug) void queryClient.invalidateQueries({ queryKey: ['salon', clinic.slug] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The service could not be removed'),
  });

  const checkPayment = useMutation({
    mutationFn: ({ booking, mode, reason }: { booking: Booking; mode: 'verify' | 'reject'; reason?: string }) =>
      api.post<Booking>(`/owner/clinic/bookings/${booking.id}/payment/${mode}`, mode === 'verify' ? {} : { reason }),
    onSuccess: (_booking, variables) => {
      toast.success(variables.mode === 'verify' ? 'Payment accepted' : 'Payment proof rejected');
      setPaymentAction(null);
      setPaymentReason('');
      refreshBookings();
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The payment could not be updated'),
  });

  if (clinicQuery.isLoading) {
    return (
      <>
        <PageHeading eyebrow={Business} title={`${Business} & bookings`} />
        <div className="h-72 animate-pulse rounded-xl border bg-muted/50" aria-hidden="true" />
      </>
    );
  }

  if (clinicQuery.isError) {
    const notClinic = clinicQuery.error instanceof ApiError && clinicQuery.error.status === 404;
    return (
      <>
        <PageHeading eyebrow={Business} title={`${Business} & bookings`} />
        {notClinic ? (
          <EmptyState
            icon={KindIcon}
            title={`This account does not have a ${business}`}
            description={`${Business} tools are for ${business} profiles. You can open a ${business} with a shop-owner account that has no shop yet.`}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button asChild variant="outline">
                  <Link to="/dashboard">Back to dashboard</Link>
                </Button>
                <Button asChild>
                  <Link to={isSalon ? '/register-salon' : '/register-clinic'}>Open a {business} profile</Link>
                </Button>
              </div>
            }
          />
        ) : (
          <ErrorState message={`The ${business} profile could not be loaded.`} onRetry={() => void clinicQuery.refetch()} />
        )}
      </>
    );
  }

  if (!clinic) return null;

  if (clinic.kind !== kind) {
    return (
      <>
        <PageHeading eyebrow={Business} title={`${Business} & bookings`} />
        <EmptyState
          icon={KindIcon}
          title={`This account does not have a ${business}`}
          description={`This page is for ${business} profiles. Open the ${clinic.kind === 'SALON' ? 'salon' : 'clinic'} page from the dashboard menu instead.`}
          action={
            <Button asChild variant="outline">
              <Link to="/dashboard">Back to dashboard</Link>
            </Button>
          }
        />
      </>
    );
  }

  const slots = slotsQuery.data?.items ?? [];
  const bookings = bookingsQuery.data?.items ?? [];
  const services = servicesQuery.data ?? [];

  return (
    <>
      <PageHeading
        eyebrow={Business}
        title={`${Business} & bookings`}
        description={`Edit your ${business} profile, publish time slots and manage ${person} appointments.`}
        actions={
          <Badge variant={clinic.status === 'APPROVED' ? 'success' : clinic.status === 'PENDING' ? 'warning' : 'destructive'}>
            {clinic.status}
          </Badge>
        }
      />

      {clinic.status !== 'APPROVED' ? (
        <div className="mb-5 rounded-xl border border-warning/30 bg-warning/[0.06] p-4 text-sm">
          <p className="font-medium">Customers cannot see or book this {business} yet.</p>
          <p className="mt-0.5 text-muted-foreground">
            You can prepare the profile, services and slots now. The {business} appears in the directory after the
            platform team approves it.
          </p>
        </div>
      ) : null}

      <div className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-primary" aria-hidden="true" />
              {Business} profile
            </CardTitle>
            <CardDescription>
              Customers see these details on your public {business} page at /{isSalon ? 'salons' : 'clinics'}/{clinic.slug}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-4 sm:grid-cols-2"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                saveProfile.mutate();
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="clinic-doctor">{isSalon ? 'Stylist name' : 'Doctor name'}</Label>
                <Input id="clinic-doctor" value={doctorName} onChange={(event) => setDoctorName(event.target.value)} maxLength={120} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="clinic-specialty">{isSalon ? 'Service type' : 'Specialty'}</Label>
                <Input id="clinic-specialty" value={specialty} onChange={(event) => setSpecialty(event.target.value)} maxLength={80} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="clinic-qualification">{isSalon ? 'Experience or certificate' : 'Qualification'}</Label>
                <Input id="clinic-qualification" value={qualification} onChange={(event) => setQualification(event.target.value)} maxLength={200} />
              </div>
              {isSalon ? (
                <div className="space-y-2">
                  <Label htmlFor="clinic-upi">UPI ID (needed for UPI payment first)</Label>
                  <Input id="clinic-upi" value={upiId} onChange={(event) => setUpiId(event.target.value)} placeholder="salon@upi" maxLength={256} />
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="clinic-reg">Registration number</Label>
                    <Input id="clinic-reg" value={registrationNumber} onChange={(event) => setRegistrationNumber(event.target.value)} maxLength={80} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="clinic-fee">Consultation fee (₹)</Label>
                    <Input id="clinic-fee" inputMode="decimal" value={consultationFee} onChange={(event) => setConsultationFee(event.target.value)} />
                  </div>
                </>
              )}
              <div className="space-y-2">
                <Label htmlFor="clinic-duration">Default slot length (minutes)</Label>
                <Input id="clinic-duration" inputMode="numeric" value={slotDuration} onChange={(event) => setSlotDuration(event.target.value)} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="clinic-bio">{isSalon ? 'About the salon' : 'About the doctor'}</Label>
                <textarea
                  id="clinic-bio"
                  rows={3}
                  value={bio}
                  onChange={(event) => setBio(event.target.value)}
                  maxLength={1000}
                  className="flex w-full rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
              {isSalon ? (
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="clinic-payment-mode">How customers pay</Label>
                  <select
                    id="clinic-payment-mode"
                    value={paymentMode}
                    onChange={(event) => setPaymentMode(event.target.value as BookingPaymentMode)}
                    className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="PAY_AT_VENUE">Pay at the salon</option>
                    <option value="UPI_PROOF">Send UPI payment proof first</option>
                  </select>
                  <p className="text-xs text-muted-foreground">
                    With UPI proof, you check the screenshot before you confirm a booking. Add a UPI ID above.
                  </p>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
                <label className="flex items-center gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-input accent-[hsl(var(--primary))]"
                    checked={isAccepting}
                    onChange={(event) => setIsAccepting(event.target.checked)}
                  />
                  Accept new bookings
                </label>
                <Button type="submit" isLoading={saveProfile.isPending}>
                  Save {business} profile
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {isSalon ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Scissors className="h-4 w-4 text-primary" aria-hidden="true" />
                Services
              </CardTitle>
              <CardDescription>
                Customers pick one or more services for one visit. Prices add up to the booking total. Hide a service to
                stop new bookings for it.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                className="grid gap-3 sm:grid-cols-[1.5fr_0.7fr_0.7fr_auto] sm:items-end"
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  const price = Number(servicePrice);
                  const minutes = Number(serviceMinutes);
                  if (serviceName.trim().length < 2) {
                    toast.error('Enter the service name');
                    return;
                  }
                  if (servicePrice.trim() === '' || !Number.isFinite(price) || price < 0) {
                    toast.error('Enter a valid price');
                    return;
                  }
                  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 480) {
                    toast.error('Use 5 to 480 minutes');
                    return;
                  }
                  addService.mutate();
                }}
              >
                <div className="space-y-1.5">
                  <Label htmlFor="svc-name">Service name</Label>
                  <Input id="svc-name" value={serviceName} onChange={(event) => setServiceName(event.target.value)} placeholder="Haircut" maxLength={80} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="svc-price">Price (₹)</Label>
                  <Input id="svc-price" inputMode="decimal" value={servicePrice} onChange={(event) => setServicePrice(event.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="svc-min">Minutes</Label>
                  <Input id="svc-min" inputMode="numeric" value={serviceMinutes} onChange={(event) => setServiceMinutes(event.target.value)} />
                </div>
                <Button type="submit" isLoading={addService.isPending}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add
                </Button>
              </form>
              {servicesQuery.isError ? (
                <ErrorState message="Services could not be loaded." onRetry={() => void servicesQuery.refetch()} />
              ) : servicesQuery.isLoading ? (
                <div className="space-y-2" aria-hidden="true">
                  {Array.from({ length: 3 }).map((_, index) => (
                    <div key={index} className="h-12 animate-pulse rounded-lg bg-muted/60" />
                  ))}
                </div>
              ) : services.length === 0 ? (
                <EmptyState
                  icon={Scissors}
                  title="No services yet"
                  description="Add your first service. Customers cannot book until at least one service is active."
                />
              ) : (
                <ul className="divide-y">
                  {services.map((service) => (
                    <li key={service.id} className="flex flex-wrap items-center gap-2 py-2.5 first:pt-0">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{service.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatMoney(service.price)} · {service.durationMinutes} min
                        </p>
                      </div>
                      <Badge variant={service.isActive ? 'success' : 'secondary'}>{service.isActive ? 'Active' : 'Hidden'}</Badge>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => toggleService.mutate(service)}
                        disabled={toggleService.isPending}
                      >
                        <Power className="h-3.5 w-3.5" aria-hidden="true" />
                        {service.isActive ? 'Hide' : 'Show'}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-destructive hover:bg-destructive/10"
                        aria-label={`Delete ${service.name}`}
                        onClick={() => setToDeleteService(service)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ) : null}

        <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr] lg:items-start">
          <div className="space-y-5">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CalendarPlus className="h-4 w-4 text-primary" aria-hidden="true" />
                  Generate slots
                </CardTitle>
                <CardDescription>Create slots for a date range and weekdays. Times use your device time zone.</CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  className="space-y-3"
                  noValidate
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (genWeekdays.length === 0) {
                      toast.error('Pick at least one weekday');
                      return;
                    }
                    generateSlots.mutate();
                  }}
                >
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="gen-from">From</Label>
                      <Input id="gen-from" type="date" value={genFrom} onChange={(event) => setGenFrom(event.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="gen-to">To</Label>
                      <Input id="gen-to" type="date" value={genTo} onChange={(event) => setGenTo(event.target.value)} />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Weekdays">
                    {WEEKDAYS.map((day) => {
                      const active = genWeekdays.includes(day.value);
                      return (
                        <button
                          key={day.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setGenWeekdays((current) =>
                              active ? current.filter((value) => value !== day.value) : [...current, day.value],
                            )
                          }
                          className={cn(
                            'rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors',
                            active ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted',
                          )}
                        >
                          {day.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="gen-start">Start</Label>
                      <Input id="gen-start" type="time" value={genStart} onChange={(event) => setGenStart(event.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="gen-end">End</Label>
                      <Input id="gen-end" type="time" value={genEnd} onChange={(event) => setGenEnd(event.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="gen-duration">Minutes</Label>
                      <Input id="gen-duration" inputMode="numeric" value={genDuration} onChange={(event) => setGenDuration(event.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="gen-break">Break</Label>
                      <Input id="gen-break" inputMode="numeric" value={genBreak} onChange={(event) => setGenBreak(event.target.value)} />
                    </div>
                  </div>
                  <Button type="submit" className="w-full" isLoading={generateSlots.isPending}>
                    Generate slots
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
                  Add one slot
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form
                  className="space-y-3"
                  noValidate
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!singleWhen) {
                      toast.error('Pick a date and time');
                      return;
                    }
                    createSlot.mutate();
                  }}
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="single-when">Start date and time</Label>
                    <Input id="single-when" type="datetime-local" value={singleWhen} onChange={(event) => setSingleWhen(event.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="single-note">Note (optional)</Label>
                    <Input
                      id="single-note"
                      value={singleNote}
                      onChange={(event) => setSingleNote(event.target.value)}
                      placeholder={isSalon ? 'Evening rush' : 'Morning OPD'}
                      maxLength={120}
                    />
                  </div>
                  <Button type="submit" variant="outline" className="w-full" isLoading={createSlot.isPending}>
                    Add slot
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-primary" aria-hidden="true" />
                Your slots
              </CardTitle>
              <CardDescription>Booked slots cannot be blocked or deleted. Cancel the appointment first.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="slot-from">Show from</Label>
                  <Input id="slot-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="slot-to">Show to</Label>
                  <Input id="slot-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
                </div>
              </div>

              {slotsQuery.isError ? (
                <ErrorState message="Slots could not be loaded." onRetry={() => void slotsQuery.refetch()} />
              ) : slotsQuery.isLoading ? (
                <div className="space-y-2" aria-hidden="true">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <div key={index} className="h-12 animate-pulse rounded-lg bg-muted/60" />
                  ))}
                </div>
              ) : slots.length === 0 ? (
                <EmptyState
                  icon={CalendarClock}
                  title="No slots in this range"
                  description={`Generate slots for your ${business} days or add one slot by hand.`}
                />
              ) : (
                <ul className="max-h-[28rem] divide-y overflow-y-auto pr-1">
                  {slots.map((slot) => (
                    <li key={slot.id} className="flex flex-wrap items-center gap-2 py-2.5 first:pt-0">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{formatWhen(slot.startsAt)}</p>
                        <p className="text-xs text-muted-foreground">
                          {slot.note ? `${slot.note} · ` : ''}
                          {slot.booking ? `${slot.booking.patientName} (${slot.booking.bookingNumber})` : 'No booking'}
                        </p>
                      </div>
                      <Badge variant={slotVariant[slot.status]}>{slot.status === 'OPEN' ? 'Open' : slot.status === 'BOOKED' ? 'Booked' : 'Blocked'}</Badge>
                      {slot.status !== 'BOOKED' ? (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => changeSlotStatus.mutate({ slotId: slot.id, status: slot.status === 'OPEN' ? 'BLOCKED' : 'OPEN' })}
                            disabled={changeSlotStatus.isPending}
                          >
                            {slot.status === 'OPEN' ? 'Block' : 'Unblock'}
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="text-destructive hover:bg-destructive/10"
                            aria-label="Delete slot"
                            onClick={() => setToDeleteSlot(slot)}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserRound className="h-4 w-4 text-primary" aria-hidden="true" />
              {isSalon ? 'Customer appointments' : 'Patient appointments'}
            </CardTitle>
            <CardDescription>
              Confirm requests and close each appointment. {isSalon ? 'Customers get' : 'Patients get'} a notification on
              every change.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {bookingsQuery.isError ? (
              <ErrorState message="Appointments could not be loaded." onRetry={() => void bookingsQuery.refetch()} />
            ) : bookingsQuery.isLoading ? (
              <div className="space-y-2" aria-hidden="true">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="h-20 animate-pulse rounded-lg bg-muted/60" />
                ))}
              </div>
            ) : bookings.length === 0 ? (
              <EmptyState
                icon={UserRound}
                title="No appointments yet"
                description={`When a ${person} reserves a slot, the appointment appears here and you get a notification.`}
              />
            ) : (
              <ul className="divide-y">
                {bookings.map((booking) => (
                  <li key={booking.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium">{booking.patientName}</p>
                        <span className="text-xs text-muted-foreground">{booking.patientPhone}</span>
                        <Badge variant={bookingVariant[booking.status]}>{bookingLabel[booking.status]}</Badge>
                        {booking.paymentMode === 'UPI_PROOF' ? (
                          <Badge variant={paymentVariant[booking.paymentStatus]}>{paymentLabel[booking.paymentStatus]}</Badge>
                        ) : null}
                      </div>
                      <p className="text-sm">
                        {formatWhen(booking.startsAt)} · {formatMoney(booking.fee)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {booking.bookingNumber} · {booking.patient.email}
                      </p>
                      {booking.items.length > 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Services: {booking.items.map((item) => `${item.name} (${formatMoney(item.price)})`).join(', ')}
                        </p>
                      ) : null}
                      <p className="text-xs text-muted-foreground">
                        {booking.paymentMode === 'UPI_PROOF' ? 'UPI payment first' : 'Pay at the salon'}
                      </p>
                      {booking.paymentRef ? <p className="text-xs text-muted-foreground">UPI ref: {booking.paymentRef}</p> : null}
                      {booking.paymentProofUrl ? (
                        <p className="text-xs">
                          <a
                            href={booking.paymentProofUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-primary hover:underline"
                          >
                            View payment screenshot
                          </a>
                        </p>
                      ) : null}
                      {booking.paymentRejectionReason ? (
                        <p className="text-xs text-muted-foreground">Payment note: {booking.paymentRejectionReason}</p>
                      ) : null}
                      {booking.reason ? <p className="text-xs text-muted-foreground">Reason: {booking.reason}</p> : null}
                      {booking.cancelReason ? <p className="text-xs text-muted-foreground">Cancellation: {booking.cancelReason}</p> : null}
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-1.5">
                      {booking.paymentMode === 'UPI_PROOF' && booking.paymentStatus === 'VERIFICATION_PENDING' ? (
                        <>
                          <Button
                            size="sm"
                            onClick={() => checkPayment.mutate({ booking, mode: 'verify' })}
                            disabled={checkPayment.isPending}
                          >
                            Accept payment
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setPaymentReason('');
                              setPaymentAction({ booking, mode: 'reject' });
                            }}
                          >
                            Reject proof
                          </Button>
                        </>
                      ) : null}
                      {booking.status === 'PENDING' ? (
                        <>
                          <Button
                            size="sm"
                            onClick={() => runBookingAction(booking, 'CONFIRMED')}
                            disabled={
                              updateBooking.isPending ||
                              (booking.paymentMode === 'UPI_PROOF' && booking.paymentStatus !== 'PAID')
                            }
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Confirm
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => runBookingAction(booking, 'REJECTED')}>
                            Decline
                          </Button>
                        </>
                      ) : null}
                      {booking.status === 'CONFIRMED' ? (
                        <>
                          <Button size="sm" onClick={() => runBookingAction(booking, 'COMPLETED')} disabled={updateBooking.isPending}>
                            Complete
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => runBookingAction(booking, 'NO_SHOW')} disabled={updateBooking.isPending}>
                            No-show
                          </Button>
                        </>
                      ) : null}
                      {booking.status === 'PENDING' || booking.status === 'CONFIRMED' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:bg-destructive/10"
                          onClick={() => runBookingAction(booking, 'CANCELLED')}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          Cancel
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={Boolean(toDeleteService)}
        title="Delete this service?"
        description={
          toDeleteService
            ? `${toDeleteService.name} will be removed from your service list. Past bookings keep their own details.`
            : undefined
        }
        confirmLabel="Delete service"
        destructive
        busy={deleteService.isPending}
        onCancel={() => setToDeleteService(null)}
        onConfirm={() => {
          if (toDeleteService) deleteService.mutate(toDeleteService.id);
        }}
      />

      <ConfirmDialog
        open={Boolean(paymentAction && paymentAction.mode === 'reject')}
        title="Reject this payment proof?"
        description={
          paymentAction
            ? `${paymentAction.booking.patientName} · ${paymentAction.booking.bookingNumber}. The customer can upload a new screenshot.`
            : undefined
        }
        confirmLabel="Reject proof"
        cancelLabel="Keep"
        destructive
        busy={checkPayment.isPending}
        onCancel={() => setPaymentAction(null)}
        onConfirm={() => {
          if (!paymentAction) return;
          if (paymentReason.trim().length < 3) {
            toast.error('Say why the payment is not accepted');
            return;
          }
          checkPayment.mutate({ booking: paymentAction.booking, mode: 'reject', reason: paymentReason.trim() });
        }}
      >
        <div className="mt-3">
          <Input
            value={paymentReason}
            onChange={(event) => setPaymentReason(event.target.value)}
            placeholder="For example: amount not received"
            aria-label="Payment rejection reason"
            maxLength={300}
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(toDeleteSlot)}
        title="Delete this slot?"
        description={toDeleteSlot ? `${formatWhen(toDeleteSlot.startsAt)} will be removed from your schedule.` : undefined}
        confirmLabel="Delete slot"
        destructive
        busy={deleteSlot.isPending}
        onCancel={() => setToDeleteSlot(null)}
        onConfirm={() => {
          if (toDeleteSlot) deleteSlot.mutate(toDeleteSlot.id);
        }}
      />

      <ConfirmDialog
        open={Boolean(bookingAction)}
        title={bookingAction?.status === 'REJECTED' ? 'Decline this appointment?' : 'Cancel this appointment?'}
        description={
          bookingAction
            ? `${bookingAction.booking.patientName} · ${formatWhen(bookingAction.booking.startsAt)}. The slot becomes open again.`
            : undefined
        }
        confirmLabel={bookingAction?.status === 'REJECTED' ? 'Decline appointment' : 'Cancel appointment'}
        cancelLabel="Keep appointment"
        destructive
        busy={updateBooking.isPending}
        onCancel={() => setBookingAction(null)}
        onConfirm={() => {
          if (!bookingAction) return;
          if (bookingReason.trim().length < 3) {
            toast.error('Say why this appointment is cancelled');
            return;
          }
          updateBooking.mutate({ booking: bookingAction.booking, status: bookingAction.status, reason: bookingReason.trim() });
        }}
      >
        <div className="mt-3">
          <Input
            value={bookingReason}
            onChange={(event) => setBookingReason(event.target.value)}
            placeholder="Reason for the patient"
            aria-label="Cancellation reason"
            maxLength={300}
          />
        </div>
      </ConfirmDialog>
    </>
  );
}
