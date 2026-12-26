import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, Eye, EyeOff, Store, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { AuthLayout } from '@/components/layout/auth-layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label, FieldError } from '@/components/ui/label';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';

const schema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(120),
  email: z.string().trim().min(1, 'Enter your email').email('Enter a valid email address'),
  phone: z
    .string()
    .trim()
    .optional()
    .refine((value) => !value || /^[0-9+\-\s]{7,20}$/.test(value), 'Enter a valid phone number'),
  password: z
    .string()
    .min(8, 'Use at least 8 characters')
    .max(72, 'Use at most 72 characters')
    .regex(/[a-zA-Z]/, 'Add at least one letter')
    .regex(/[0-9]/, 'Add at least one number'),
});

type FormValues = z.infer<typeof schema>;
type AccountType = 'CUSTOMER' | 'SHOP_OWNER';

export function RegisterPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const registerUser = useAuthStore((state) => state.register);
  const [accountType, setAccountType] = useState<AccountType>(
    searchParams.get('accountType') === 'SHOP_OWNER' ? 'SHOP_OWNER' : 'CUSTOMER',
  );
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const plan = searchParams.get('plan');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { fullName: '', email: '', phone: '', password: '' },
  });

  const onSubmit = async (values: FormValues) => {
    setFormError(null);
    try {
      const user = await registerUser({
        fullName: values.fullName,
        email: values.email,
        ...(values.phone ? { phone: values.phone } : {}),
        password: values.password,
        accountType,
      });
      toast.success('Your account is ready');
      navigate(user.roles.includes('SHOP_OWNER') ? '/dashboard' : '/account', { replace: true });
    } catch (error) {
      if (error instanceof ApiError && error.status === 422 && error.details) {
        const details = error.details as Record<string, string[]>;
        setFormError(Object.values(details).flat()[0] ?? error.message);
      } else {
        setFormError(error instanceof ApiError ? error.message : 'Could not create the account. Please try again.');
      }
    }
  };

  return (
    <AuthLayout
      title="Create your DukaanHub account"
      subtitle="One account for shopping and selling. Choose how you want to start."
      footer={
        <>
          Already registered?{' '}
          <Link to="/login" className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {plan ? (
          <p className="rounded-lg border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            You selected the <span className="font-medium capitalize text-foreground">{plan}</span> plan. Create
            your shop first, then pay for the plan from Plan &amp; billing. Your shop goes live after approval and
            payment.
          </p>
        ) : null}

        {formError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {formError}
          </div>
        ) : null}

        <fieldset>
          <legend className="mb-2 text-sm font-medium">I am creating an account to</legend>
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                { value: 'CUSTOMER', label: 'Shop online', hint: 'Browse nearby shops', icon: UserRound },
                { value: 'SHOP_OWNER', label: 'Sell online', hint: 'Open my own store', icon: Store },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setAccountType(option.value)}
                aria-pressed={accountType === option.value}
                className={cn(
                  'flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors',
                  accountType === option.value
                    ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                    : 'hover:bg-muted',
                )}
              >
                <option.icon
                  className={cn('h-4 w-4', accountType === option.value ? 'text-primary' : 'text-muted-foreground')}
                  aria-hidden="true"
                />
                <span className="text-sm font-medium">{option.label}</span>
                <span className="text-[11px] text-muted-foreground">{option.hint}</span>
              </button>
            ))}
          </div>
          {accountType === 'SHOP_OWNER' ? (
            <p className="mt-2 text-[11px] text-muted-foreground">
              Shop owner accounts also get a customer account, so you can shop from other shops.
            </p>
          ) : null}
        </fieldset>

        <div className="space-y-2">
          <Label htmlFor="fullName">Full name</Label>
          <Input
            id="fullName"
            autoComplete="name"
            placeholder="Aarav Mehta"
            aria-invalid={Boolean(errors.fullName)}
            aria-describedby={errors.fullName ? 'fullName-error' : undefined}
            {...register('fullName')}
          />
          <FieldError id="fullName-error" message={errors.fullName?.message} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="email">Email address</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@shop.com"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'email-error' : undefined}
            {...register('email')}
          />
          <FieldError id="email-error" message={errors.email?.message} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="phone">
            Phone number <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id="phone"
            type="tel"
            autoComplete="tel"
            placeholder="+91 98765 43210"
            aria-invalid={Boolean(errors.phone)}
            aria-describedby={errors.phone ? 'phone-error' : undefined}
            {...register('phone')}
          />
          <FieldError id="phone-error" message={errors.phone?.message} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              aria-invalid={Boolean(errors.password)}
              aria-describedby="password-hint"
              {...register('password')}
            />
            <button
              type="button"
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {errors.password ? (
            <FieldError id="password-hint" message={errors.password.message} />
          ) : (
            <p id="password-hint" className="text-[11px] text-muted-foreground">
              Use at least 8 characters with one letter and one number.
            </p>
          )}
        </div>

        <Button type="submit" className="w-full" size="lg" isLoading={isSubmitting}>
          {accountType === 'SHOP_OWNER' ? 'Create shop owner account' : 'Create customer account'}
        </Button>

        <p className="text-[11px] leading-relaxed text-muted-foreground">
          By creating an account you agree to keep your shop details accurate. DukaanHub may verify shop
          registrations before they appear in the marketplace.
        </p>
      </form>
    </AuthLayout>
  );
}
