import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Clock, Save, Scissors } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label, FieldError } from '@/components/ui/label';
import { ApiError, api } from '@/lib/api';

const schema = z
  .object({
    name: z.string().trim().min(2, 'Enter the salon name').max(120),
    doctorName: z.string().trim().min(2, 'Enter the stylist name').max(120),
    specialty: z.string().trim().min(2, 'Enter the service type').max(80),
    qualification: z.string().trim().max(200).optional(),
    slotDurationMinutes: z
      .string()
      .trim()
      .refine((value) => value !== '' && Number.isInteger(Number(value)) && Number(value) >= 5 && Number(value) <= 240, 'Use 5 to 240 minutes'),
    bio: z.string().trim().max(1000).optional(),
    phone: z.string().trim().regex(/^[0-9+\-\s]{7,20}$/, 'Enter a valid phone number'),
    email: z.string().trim().email('Enter a valid email address').or(z.literal('')).optional(),
    addressLine1: z.string().trim().min(3, 'Enter the salon address').max(200),
    city: z.string().trim().min(2, 'Enter your city').max(80),
    state: z.string().trim().max(80).optional(),
    postalCode: z.string().trim().regex(/^[0-9]{5,6}$/, 'Use a 5 or 6 digit postal code').or(z.literal('')).optional(),
    upiId: z
      .string()
      .trim()
      .refine((value) => !value || /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(value), 'Enter a UPI ID like salon@upi'),
    paymentMode: z.enum(['PAY_AT_VENUE', 'UPI_PROOF']),
  })
  .refine((value) => value.paymentMode !== 'UPI_PROOF' || Boolean(value.upiId.trim()), {
    message: 'Add a UPI ID so customers can pay you',
    path: ['upiId'],
  });

type FormValues = z.infer<typeof schema>;

export function RegisterSalonPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      doctorName: '',
      specialty: '',
      qualification: '',
      slotDurationMinutes: '30',
      bio: '',
      phone: '',
      email: '',
      addressLine1: '',
      city: '',
      state: '',
      postalCode: '',
      upiId: '',
      paymentMode: 'PAY_AT_VENUE',
    },
  });

  const paymentMode = watch('paymentMode');

  const onSubmit = async (values: FormValues) => {
    try {
      await api.post('/salons', {
        name: values.name,
        doctorName: values.doctorName,
        specialty: values.specialty,
        qualification: values.qualification || null,
        registrationNumber: null,
        consultationFee: 0,
        slotDurationMinutes: Number(values.slotDurationMinutes),
        bio: values.bio || null,
        phone: values.phone,
        email: values.email || null,
        addressLine1: values.addressLine1,
        city: values.city,
        state: values.state || null,
        postalCode: values.postalCode || null,
        upiId: values.upiId || null,
        upiName: values.name,
        paymentMode: values.paymentMode,
      });
      toast.success('Salon submitted for approval');
      await queryClient.invalidateQueries({ queryKey: ['owner-shop'] });
      void queryClient.invalidateQueries({ queryKey: ['owner-clinic'] });
      navigate('/dashboard/salon');
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'The salon could not be registered');
    }
  };

  return (
    <div className="container py-8">
      <PageHeading
        eyebrow="Salon setup"
        title="Open your salon profile"
        description="Add the stylist and salon details. The platform team reviews every salon before it appears to customers."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/salons">
              <Scissors className="h-4 w-4" aria-hidden="true" />
              See salons
            </Link>
          </Button>
        }
      />

      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr] lg:items-start">
          <div className="space-y-5">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Scissors className="h-4 w-4 text-primary" aria-hidden="true" />
                  Stylist and salon
                </CardTitle>
                <CardDescription>Customers see this on your salon page.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="name">Salon name</Label>
                  <Input id="name" aria-invalid={Boolean(errors.name)} {...register('name')} />
                  <FieldError message={errors.name?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="doctorName">Stylist name</Label>
                  <Input id="doctorName" aria-invalid={Boolean(errors.doctorName)} {...register('doctorName')} />
                  <FieldError message={errors.doctorName?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="specialty">Service type</Label>
                  <Input id="specialty" placeholder="Hair & beauty" aria-invalid={Boolean(errors.specialty)} {...register('specialty')} />
                  <FieldError message={errors.specialty?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="qualification">Experience or certificate (optional)</Label>
                  <Input id="qualification" placeholder="5 years, advanced hair styling" {...register('qualification')} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="bio">About the salon (optional)</Label>
                  <textarea
                    id="bio"
                    rows={3}
                    className="flex w-full rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    {...register('bio')}
                  />
                  <FieldError message={errors.bio?.message} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Salon address and contact</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="addressLine1">Address line 1</Label>
                  <Input id="addressLine1" aria-invalid={Boolean(errors.addressLine1)} {...register('addressLine1')} />
                  <FieldError message={errors.addressLine1?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="city">City</Label>
                  <Input id="city" aria-invalid={Boolean(errors.city)} {...register('city')} />
                  <FieldError message={errors.city?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="state">State (optional)</Label>
                  <Input id="state" {...register('state')} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="postalCode">Postal code (optional)</Label>
                  <Input id="postalCode" inputMode="numeric" aria-invalid={Boolean(errors.postalCode)} {...register('postalCode')} />
                  <FieldError message={errors.postalCode?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone number</Label>
                  <Input id="phone" type="tel" aria-invalid={Boolean(errors.phone)} {...register('phone')} />
                  <FieldError message={errors.phone?.message} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="email">Email (optional)</Label>
                  <Input id="email" type="email" aria-invalid={Boolean(errors.email)} {...register('email')} />
                  <FieldError message={errors.email?.message} />
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-5">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
                  Slots and payment
                </CardTitle>
                <CardDescription>You can change these later from the salon dashboard.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="slotDurationMinutes">Default slot length (minutes)</Label>
                  <Input id="slotDurationMinutes" inputMode="numeric" aria-invalid={Boolean(errors.slotDurationMinutes)} {...register('slotDurationMinutes')} />
                  <FieldError message={errors.slotDurationMinutes?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="upiId">UPI ID {paymentMode === 'UPI_PROOF' ? '' : '(optional)'}</Label>
                  <Input id="upiId" placeholder="salon@upi" aria-invalid={Boolean(errors.upiId)} {...register('upiId')} />
                  <FieldError message={errors.upiId?.message} />
                </div>
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">How do customers pay?</legend>
                  <label className="flex items-start gap-2.5 rounded-lg border p-2.5 text-sm">
                    <input type="radio" value="PAY_AT_VENUE" className="mt-0.5 accent-[hsl(var(--primary))]" {...register('paymentMode')} />
                    <span>
                      Pay at the salon
                      <span className="block text-xs text-muted-foreground">The customer pays you in person.</span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 rounded-lg border p-2.5 text-sm">
                    <input type="radio" value="UPI_PROOF" className="mt-0.5 accent-[hsl(var(--primary))]" {...register('paymentMode')} />
                    <span>
                      Send UPI proof first
                      <span className="block text-xs text-muted-foreground">The customer pays to your UPI ID and uploads a screenshot. You check it before you confirm.</span>
                    </span>
                  </label>
                </fieldset>
              </CardContent>
            </Card>

            <Button type="submit" size="lg" className="w-full" isLoading={isSubmitting}>
              <Save className="h-4 w-4" aria-hidden="true" />
              Submit salon for approval
            </Button>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              One account can own one shop, clinic or salon. Add your services and time slots from the salon dashboard.
            </p>
          </div>
        </div>
      </form>
    </div>
  );
}
