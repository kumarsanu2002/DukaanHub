import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, KeyRound, MailCheck } from 'lucide-react';
import { toast } from 'sonner';
import { AuthLayout } from '@/components/layout/auth-layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, api } from '@/lib/api';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const forgot = useMutation({
    mutationFn: () => api.post('/auth/forgot-password', { email: email.trim() }),
    onSuccess: () => setSent(true),
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'Could not send the email'),
  });

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter your email and we will send a link to choose a new password."
      footer={
        <Link to="/login" className="font-medium text-primary hover:underline">
          Back to sign in
        </Link>
      }
    >
      {sent ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-success/30 bg-success/[0.06] p-4 text-sm">
          <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          <div>
            <p className="font-medium">Check your email</p>
            <p className="mt-1 text-muted-foreground">
              If an account exists for {email}, a reset link is on its way. The link works for 1 hour.
            </p>
          </div>
        </div>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
              toast.error('Enter a valid email address');
              return;
            }
            forgot.mutate();
          }}
          noValidate
        >
          <div className="space-y-2">
            <Label htmlFor="forgot-email">Email address</Label>
            <Input id="forgot-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <Button type="submit" className="w-full" size="lg" isLoading={forgot.isPending}>
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const reset = useMutation({
    mutationFn: () => api.post('/auth/reset-password', { token, password }),
    onSuccess: () => {
      toast.success('Password changed. Sign in with your new password.');
      navigate('/login', { replace: true });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not reset the password'),
  });

  const submit = () => {
    setError(null);
    if (!token) return setError('This reset link is not complete.');
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      return setError('Use at least 8 characters with a letter and a number.');
    }
    if (password !== confirm) return setError('The two passwords do not match.');
    reset.mutate();
  };

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="After you save it, old sessions are signed out."
      footer={
        <Link to="/login" className="font-medium text-primary hover:underline">
          Back to sign in
        </Link>
      }
    >
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        {error ? (
          <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {error}
          </p>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor="new-password">New password</Label>
          <Input id="new-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm-password">Confirm new password</Label>
          <Input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>
        <Button type="submit" className="w-full" size="lg" isLoading={reset.isPending}>
          Save new password
        </Button>
      </form>
    </AuthLayout>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [state, setState] = useState<'loading' | 'done' | 'error'>('loading');
  const [message, setMessage] = useState('Checking your link…');

  useEffect(() => {
    if (!token) {
      setState('error');
      setMessage('This verification link is not complete.');
      return;
    }
    api
      .post<{ verified: boolean; email: string }>('/auth/verify-email', { token })
      .then(() => {
        setState('done');
        setMessage('Your email address is verified.');
      })
      .catch((error: unknown) => {
        setState('error');
        setMessage(error instanceof ApiError ? error.message : 'The link could not be checked. Try again.');
      });
  }, [token]);

  return (
    <AuthLayout
      title="Email verification"
      subtitle="Confirm your email so order and account messages reach you."
      footer={
        <Link to="/account" className="font-medium text-primary hover:underline">
          Go to my account
        </Link>
      }
    >
      <div className="flex items-start gap-2.5 rounded-lg border p-4 text-sm">
        {state === 'done' ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
        ) : state === 'error' ? (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
        ) : null}
        <p>{message}</p>
      </div>
    </AuthLayout>
  );
}
