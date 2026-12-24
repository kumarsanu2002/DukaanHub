import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, ImagePlus, MapPin, Scissors, Stethoscope, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { cn, formatMoney } from '@/lib/utils';
import type { Booking, BookingStatus } from '@/types/api';

const statusVariant: Record<BookingStatus, 'success' | 'warning' | 'destructive' | 'secondary' | 'default'> = {
  PENDING: 'warning',
  CONFIRMED: 'success',
  COMPLETED: 'default',
  CANCELLED: 'secondary',
  REJECTED: 'destructive',
  NO_SHOW: 'secondary',
};

const statusLabel: Record<BookingStatus, string> = {
  PENDING: 'Waiting for clinic',
  CONFIRMED: 'Confirmed',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  REJECTED: 'Declined',
  NO_SHOW: 'Missed',
};

const filters: Array<{ value: string; label: string }> = [
  { value: '', label: 'All' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

function formatWhen(iso: string) {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));
}

type BookingPage = { items: Booking[]; pagination: { page: number; perPage: number; total: number; totalPages: number } };

/** Upload box for salons that ask for a UPI payment screenshot before they confirm. */
function BookingPaymentBox({ booking }: { booking: Booking }) {
  const queryClient = useQueryClient();
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [transactionRef, setTransactionRef] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const uploadProof = useMutation({
    mutationFn: async () => {
      if (!proofFile) throw new Error('Choose a screenshot of your payment');
      const formData = new FormData();
      formData.append('proof', proofFile);
      if (transactionRef.trim()) formData.append('upiTransactionRef', transactionRef.trim());
      return api.upload<Booking>(`/bookings/${booking.id}/payment-proof`, formData);
    },
    onSuccess: () => {
      toast.success('Payment proof sent. The salon will check it.');
      setProofFile(null);
      setTransactionRef('');
      if (fileRef.current) fileRef.current.value = '';
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? error.message : 'The payment proof could not be uploaded'),
  });

  return (
    <div className="mt-2 space-y-3 rounded-lg border bg-muted/20 p-3">
      <p className="text-xs text-muted-foreground">
        Pay {formatMoney(booking.fee)} by UPI{booking.clinic.upiId ? ` to ${booking.clinic.upiId}` : ''}, then upload the
        payment screenshot here. The salon confirms after it checks the payment.
      </p>
      <div className="space-y-1.5">
        <Label htmlFor={`proof-${booking.id}`}>Payment screenshot</Label>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed bg-card px-4 py-2.5 text-sm hover:bg-muted/60"
        >
          <ImagePlus className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          {proofFile ? proofFile.name : 'Choose an image'}
        </button>
        <input
          ref={fileRef}
          id={`proof-${booking.id}`}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(event) => setProofFile(event.target.files?.[0] ?? null)}
        />
        <p className="text-[11px] text-muted-foreground">JPEG, PNG or WebP up to 5 MB.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`upi-ref-${booking.id}`}>UPI reference (optional)</Label>
        <Input
          id={`upi-ref-${booking.id}`}
          value={transactionRef}
          maxLength={64}
          placeholder="For example 123456789012"
          onChange={(event) => setTransactionRef(event.target.value)}
        />
      </div>
      <Button size="sm" isLoading={uploadProof.isPending} disabled={!proofFile} onClick={() => uploadProof.mutate()}>
        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
        Send payment proof
      </Button>
    </div>
  );
}

export function BookingsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [toCancel, setToCancel] = useState<Booking | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const query = useQuery({
    queryKey: ['bookings', status, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), perPage: '10' });
      if (status) params.set('status', status);
      return api.get<BookingPage>(`/bookings?${params.toString()}`);
    },
  });

  const cancel = useMutation({
    mutationFn: (booking: Booking) => api.post<Booking>(`/bookings/${booking.id}/cancel`, { reason: cancelReason.trim() || null }),
    onSuccess: () => {
      toast.success('Appointment cancelled');
      setToCancel(null);
      setCancelReason('');
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['clinic'] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The appointment could not be cancelled'),
  });

  const bookings = query.data?.items ?? [];
  const pagination = query.data?.pagination;

  return (
    <>
      <div className="container py-8">
        <PageHeading
          eyebrow="Appointments"
          title="My bookings"
          description="Your clinic and salon reservations, their status and the time you chose."
          actions={
            <Button asChild variant="outline" size="sm">
              <Link to="/clinics">
                <Stethoscope className="h-4 w-4" aria-hidden="true" />
                Find a clinic
              </Link>
            </Button>
          }
        />

        <div className="mb-5 flex flex-wrap gap-2" aria-label="Filter bookings">
          {filters.map((entry) => (
            <button
              key={entry.value}
              type="button"
              onClick={() => {
                setStatus(entry.value);
                setPage(1);
              }}
              aria-pressed={status === entry.value}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
                status === entry.value
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'bg-card text-muted-foreground hover:text-foreground',
              )}
            >
              {entry.label}
            </button>
          ))}
        </div>

        {query.isError ? (
          <ErrorState message="Your bookings could not be loaded." onRetry={() => void query.refetch()} />
        ) : query.isLoading ? (
          <div className="space-y-3" aria-hidden="true">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="h-32 animate-pulse rounded-xl border bg-muted/50" />
            ))}
          </div>
        ) : bookings.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title="No appointments yet"
            description="Find a clinic, pick an open slot and send a request. Your bookings will appear here."
            action={
              <Button asChild>
                <Link to="/clinics">Browse clinics</Link>
              </Button>
            }
          />
        ) : (
          <div className="space-y-4">
            {bookings.map((booking) => (
              <Card key={booking.id}>
                <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold">{booking.doctorName}</p>
                      <span className="text-xs text-muted-foreground">{booking.specialty}</span>
                      <Badge variant={statusVariant[booking.status]}>
                        {booking.status === 'PENDING' && booking.clinic.kind === 'SALON'
                          ? 'Waiting for salon'
                          : statusLabel[booking.status]}
                      </Badge>
                      {booking.clinic.kind === 'SALON' ? (
                        <Badge variant={booking.paymentStatus === 'PAID' ? 'success' : booking.paymentStatus === 'REJECTED' ? 'destructive' : 'outline'}>
                          {booking.paymentMode === 'PAY_AT_VENUE'
                            ? 'Pay at salon'
                            : booking.paymentStatus === 'UNPAID'
                              ? 'UPI payment due'
                              : booking.paymentStatus === 'VERIFICATION_PENDING'
                                ? 'Proof sent · checking'
                                : booking.paymentStatus === 'PAID'
                                  ? 'Paid'
                                  : booking.paymentStatus === 'REJECTED'
                                    ? 'Proof rejected'
                                    : booking.paymentStatus}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="flex items-center gap-1.5 text-sm">
                      {booking.clinic.kind === 'SALON' ? (
                        <Scissors className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      ) : (
                        <Stethoscope className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      )}
                      {booking.clinic.name}
                      {booking.clinic.city ? (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <MapPin className="h-3 w-3" aria-hidden="true" />
                          {booking.clinic.city}
                        </span>
                      ) : null}
                    </p>
                    <p className="flex items-center gap-1.5 text-sm font-medium">
                      <CalendarClock className="h-4 w-4 text-primary" aria-hidden="true" />
                      {formatWhen(booking.startsAt)}
                    </p>
                    {booking.items.length > 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Services: {booking.items.map((item) => item.name).join(', ')}
                        {booking.totalDurationMinutes > 0 ? ` · about ${booking.totalDurationMinutes} min` : ''}
                      </p>
                    ) : null}
                    <p className="text-xs text-muted-foreground">
                      {booking.bookingNumber} · {formatMoney(booking.fee)}{' '}
                      {booking.clinic.kind === 'SALON' ? 'total' : 'consultation'} ·{' '}
                      {booking.clinic.kind === 'SALON' ? 'Name' : 'Patient'}: {booking.patientName}
                    </p>
                    {booking.paymentMode === 'UPI_PROOF' && booking.paymentRejectionReason ? (
                      <p className="text-xs text-destructive">Payment note: {booking.paymentRejectionReason}</p>
                    ) : null}
                    {booking.paymentMode === 'UPI_PROOF' &&
                    (booking.paymentStatus === 'UNPAID' || booking.paymentStatus === 'REJECTED') &&
                    (booking.status === 'PENDING' || booking.status === 'CONFIRMED') ? (
                      <BookingPaymentBox booking={booking} />
                    ) : null}
                    {booking.clinic.kind === 'SALON' && booking.paymentMode === 'PAY_AT_VENUE' ? (
                      <p className="text-xs text-muted-foreground">
                        Pay {formatMoney(booking.fee)} at the salon on the day of your visit.
                      </p>
                    ) : null}
                    {booking.reason ? <p className="text-xs text-muted-foreground">Reason: {booking.reason}</p> : null}
                    {booking.clinicNote ? <p className="text-xs text-muted-foreground">Clinic note: {booking.clinicNote}</p> : null}
                    {booking.cancelReason ? <p className="text-xs text-muted-foreground">Cancellation: {booking.cancelReason}</p> : null}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/${booking.clinic.kind === 'SALON' ? 'salons' : 'clinics'}/${booking.clinic.slug}`}>
                        {booking.clinic.kind === 'SALON' ? 'Salon page' : 'Clinic page'}
                      </Link>
                    </Button>
                    {booking.canCancel ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:bg-destructive/10"
                        onClick={() => {
                          setCancelReason('');
                          setToCancel(booking);
                        }}
                      >
                        Cancel
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            ))}

            {pagination && pagination.totalPages > 1 ? (
              <div className="flex items-center justify-between border-t pt-4">
                <p className="text-sm text-muted-foreground">
                  Page {pagination.page} of {pagination.totalPages}
                </p>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((current) => current + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(toCancel)}
        title="Cancel this appointment?"
        description={
          toCancel
            ? `${toCancel.doctorName} on ${formatWhen(toCancel.startsAt)}. The slot opens again for others.`
            : undefined
        }
        confirmLabel="Cancel appointment"
        cancelLabel="Keep appointment"
        destructive
        busy={cancel.isPending}
        onCancel={() => setToCancel(null)}
        onConfirm={() => {
          if (toCancel) cancel.mutate(toCancel);
        }}
      >
        <div className="mt-3">
          <Input
            value={cancelReason}
            onChange={(event) => setCancelReason(event.target.value)}
            placeholder="Reason (optional)"
            aria-label="Cancellation reason"
            maxLength={300}
          />
        </div>
      </ConfirmDialog>
    </>
  );
}
