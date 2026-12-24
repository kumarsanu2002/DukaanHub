import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { PageLoader } from '@/components/ui/states';
import { useAuthStore } from '@/stores/auth';
import type { Role } from '@/types/api';

/** Client-side guard. The API enforces the same rules on every request. */
export function RequireAuth({ roles }: { roles?: Role[] }) {
  const { status, user } = useAuthStore();
  const location = useLocation();

  if (status === 'idle' || status === 'loading') return <PageLoader />;

  if (status === 'anonymous' || !user) {
    const redirect = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(redirect)}`} replace />;
  }

  if (roles && !roles.some((role) => user.roles.includes(role))) {
    return (
      <div className="container flex min-h-[60vh] flex-col items-center justify-center text-center">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">403</p>
        <h1 className="mt-2 text-2xl font-semibold">This area is for a different role</h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          Your account does not have access to this dashboard. Sign in with the right account or return to the
          marketplace.
        </p>
        <a href="/" className="mt-6 text-sm font-medium text-primary hover:underline">
          Back to marketplace
        </a>
      </div>
    );
  }

  return <Outlet />;
}
