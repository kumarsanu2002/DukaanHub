import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Search, ShieldCheck, UserX } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';
import type { AdminUserRow } from '@/types/api';

const roleLabels: Record<string, string> = {
  CUSTOMER: 'Customer',
  SHOP_OWNER: 'Owner',
  STAFF: 'Staff',
  SUPER_ADMIN: 'Admin',
};

export function AdminUsersPage() {
  const currentUserId = useAuthStore((state) => state.user?.id);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pendingAction, setPendingAction] = useState<AdminUserRow | null>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['admin-users', page, search],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), perPage: '10' });
      if (search) params.set('search', search);
      return api.getPage<AdminUserRow>(`/admin/users?${params.toString()}`);
    },
  });

  const users = data?.items ?? [];
  const meta = data?.meta;

  const toggleStatus = useMutation({
    mutationFn: (user: AdminUserRow) =>
      api.patch<{ id: string; isActive: boolean }>(`/admin/users/${user.id}/status`, {
        isActive: !user.isActive,
      }),
    onSuccess: (result, user) => {
      toast.success(result.isActive ? `${user.fullName} can sign in again` : `${user.fullName} is suspended`);
      setPendingAction(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'The status could not be changed');
    },
  });

  return (
    <>
      <PageHeading
        eyebrow="Admin console"
        title="Users"
        description="Suspend or restore accounts. Suspending a user ends their sessions immediately."
      />

      <Card>
        <CardContent className="pt-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search by name or email"
                className="pl-9"
                aria-label="Search users"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {meta ? `${meta.total} user${meta.total === 1 ? '' : 's'}` : 'Users across the platform'}
            </p>
          </div>

          {isError ? (
            <ErrorState message="The user list could not be loaded." onRetry={() => void refetch()} />
          ) : isLoading ? (
            <div className="space-y-3 py-4">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="h-12 animate-pulse rounded-lg bg-muted/70" />
              ))}
            </div>
          ) : users.length === 0 ? (
            <EmptyState
              icon={Search}
              title="No users match this search"
              description="Try a different name or email address."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="pb-2 font-medium">User</th>
                    <th className="pb-2 font-medium">Roles</th>
                    <th className="pb-2 font-medium">Joined</th>
                    <th className="pb-2 font-medium">Last sign-in</th>
                    <th className="pb-2 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {users.map((user) => (
                    <tr key={user.id}>
                      <td className="py-3">
                        <p className="font-medium">{user.fullName}</p>
                        <p className="text-xs text-muted-foreground">{user.email}</p>
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-1">
                          {user.roles.map((role) => (
                            <Badge key={role} variant={role === 'SUPER_ADMIN' ? 'warning' : 'secondary'}>
                              {role === 'SUPER_ADMIN' ? (
                                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                              ) : null}
                              {roleLabels[role] ?? role}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 text-muted-foreground">{formatDate(user.createdAt)}</td>
                      <td className="py-3 text-muted-foreground">{formatDate(user.lastLoginAt)}</td>
                      <td className="py-3">
                        <div className="flex items-center justify-end gap-2">
                          <Badge variant={user.isActive ? 'success' : 'destructive'}>
                            {user.isActive ? 'Active' : 'Suspended'}
                          </Badge>
                          {user.id === currentUserId ? (
                            <Badge variant="secondary">You</Badge>
                          ) : (
                            <Button
                              size="sm"
                              variant={user.isActive ? 'ghost' : 'outline'}
                              className={user.isActive ? 'text-destructive hover:bg-destructive/10' : ''}
                              onClick={() => setPendingAction(user)}
                            >
                              <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                              {user.isActive ? 'Suspend' : 'Restore'}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {meta && meta.totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-between border-t pt-4">
              <p className="text-xs text-muted-foreground">
                Page {meta.page} of {meta.totalPages}
              </p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={meta.page <= 1 || isFetching}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={meta.page >= meta.totalPages || isFetching}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Next
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : null}

          {isFetching && !isLoading ? (
            <div className="mt-3 flex justify-center">
              <Spinner label="Updating" />
            </div>
          ) : null}
        </CardContent>
      </Card>

      {pendingAction ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-sm rounded-xl border bg-card p-5 shadow-xl">
            <h2 id="confirm-title" className="text-base font-semibold">
              {pendingAction.isActive ? 'Suspend this account?' : 'Restore this account?'}
            </h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {pendingAction.isActive
                ? `${pendingAction.fullName} will be signed out and cannot sign in until you restore the account.`
                : `${pendingAction.fullName} will be able to sign in again.`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setPendingAction(null)}>
                Cancel
              </Button>
              <Button
                variant={pendingAction.isActive ? 'destructive' : 'default'}
                isLoading={toggleStatus.isPending}
                onClick={() => toggleStatus.mutate(pendingAction)}
              >
                {pendingAction.isActive ? 'Suspend account' : 'Restore account'}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
