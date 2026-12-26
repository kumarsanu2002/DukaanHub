import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, MapPin, Search, Settings2, ShieldOff, Store, XCircle } from 'lucide-react';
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
import { formatDate } from '@/lib/utils';
import type { AdminShopRow } from '@/types/api';

type StatusFilter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED' | 'ALL';

const statusVariant: Record<string, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  APPROVED: 'success',
  PENDING: 'warning',
  REJECTED: 'destructive',
  SUSPENDED: 'secondary',
};

export function AdminShopsPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<StatusFilter>('PENDING');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [rejecting, setRejecting] = useState<AdminShopRow | null>(null);
  const [reason, setReason] = useState('');
  const [pendingChange, setPendingChange] = useState<{ shop: AdminShopRow; status: 'APPROVED' | 'SUSPENDED' } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const query = useQuery({
    queryKey: ['admin-shops', status, search, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), perPage: '10' });
      if (status !== 'ALL') params.set('status', status);
      if (search) params.set('search', search);
      return api.getPage<AdminShopRow>(`/admin/shops?${params.toString()}`);
    },
  });

  const updateStatus = useMutation({
    mutationFn: (input: { shop: AdminShopRow; status: 'APPROVED' | 'REJECTED' | 'SUSPENDED'; reason?: string }) =>
      api.patch<{ id: string; status: string }>(`/admin/shops/${input.shop.id}/status`, {
        status: input.status,
        ...(input.reason ? { rejectionReason: input.reason } : {}),
      }),
    onSuccess: (_, input) => {
      const verb = input.status === 'APPROVED' ? 'approved' : input.status === 'REJECTED' ? 'rejected' : 'suspended';
      toast.success(`${input.shop.name} ${verb}`);
      setRejecting(null);
      setReason('');
      setPendingChange(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-shops'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['marketplace-categories'] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The shop status could not be changed'),
  });

  const shops = query.data?.items ?? [];
  const meta = query.data?.meta;

  return (
    <>
      <PageHeading
        eyebrow="Admin console"
        title="Shops"
        description="Review new shops, approve them for the marketplace, or suspend a shop that breaks the rules."
      />

      <Card>
        <CardContent className="pt-5">
          <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Shop status filter">
              {(['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'ALL'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setStatus(value);
                    setPage(1);
                  }}
                  aria-pressed={status === value}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                    status === value
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:bg-muted'
                  }`}
                >
                  {value === 'ALL' ? 'All shops' : value.charAt(0) + value.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
            <div className="relative w-full xl:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search shop, city or owner email"
                className="pl-9"
                aria-label="Search shops"
              />
            </div>
          </div>

          {query.isError ? (
            <ErrorState message="Shops could not be loaded." onRetry={() => void query.refetch()} />
          ) : query.isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="h-28 animate-pulse rounded-xl bg-muted/70" />
              ))}
            </div>
          ) : shops.length === 0 ? (
            <EmptyState
              icon={Store}
              title={status === 'PENDING' ? 'No shops waiting for approval' : 'No shops in this list'}
              description={
                status === 'PENDING'
                  ? 'New shop registrations appear here for review.'
                  : 'Try a different status filter or search.'
              }
            />
          ) : (
            <ul className="space-y-3">
              {shops.map((shop) => (
                <li key={shop.id} className="rounded-xl border p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex min-w-0 gap-3">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                        {shop.logoUrl ? (
                          <img src={shop.logoUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                        ) : (
                          <Store className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium">{shop.name}</p>
                          <Badge variant={statusVariant[shop.status] ?? 'secondary'}>{shop.status}</Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">/shop/{shop.slug}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {shop.owner.fullName} · {shop.owner.email}
                          {shop.owner.phone ? ` · ${shop.owner.phone}` : ''}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <MapPin className="h-3 w-3" aria-hidden="true" />
                            {[shop.addressLine1, shop.city].filter(Boolean).join(', ') || 'No address'}
                          </span>
                          <span>{shop.productCount} products</span>
                          <span>Joined {formatDate(shop.createdAt)}</span>
                          <span>{shop.upiId ? `UPI ${shop.upiId}` : 'No UPI ID'}</span>
                        </div>
                        {shop.categories.length > 0 ? (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {shop.categories.map((category) => (
                              <Badge key={category.id} variant="secondary">
                                {category.name}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-2 text-xs text-warning">No marketplace category selected</p>
                        )}
                        {shop.status === 'REJECTED' && shop.rejectionReason ? (
                          <p className="mt-2 rounded-lg bg-destructive/5 px-2.5 py-1.5 text-xs text-destructive">
                            Reason: {shop.rejectionReason}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap gap-2 lg:justify-end">
                      <Link
                        to={`/admin/shops/${shop.id}`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors hover:bg-muted"
                      >
                        <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Manage
                      </Link>
                      {shop.status !== 'APPROVED' ? (
                        <Button
                          size="sm"
                          onClick={() => setPendingChange({ shop, status: 'APPROVED' })}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Approve
                        </Button>
                      ) : null}
                      {shop.status !== 'REJECTED' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-destructive"
                          onClick={() => {
                            setRejecting(shop);
                            setReason('');
                          }}
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Reject
                        </Button>
                      ) : null}
                      {shop.status === 'APPROVED' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:bg-destructive/10"
                          onClick={() => setPendingChange({ shop, status: 'SUSPENDED' })}
                        >
                          <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                          Suspend
                        </Button>
                      ) : null}
                      {shop.status === 'SUSPENDED' ? (
                        <Button size="sm" variant="outline" onClick={() => setPendingChange({ shop, status: 'APPROVED' })}>
                          Reactivate
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {meta && meta.totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-between border-t pt-4">
              <p className="text-xs text-muted-foreground">
                Page {meta.page} of {meta.totalPages}
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={meta.page <= 1} onClick={() => setPage((value) => value - 1)}>
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(pendingChange)}
        title={pendingChange?.status === 'APPROVED' ? 'Approve this shop?' : 'Suspend this shop?'}
        description={
          pendingChange?.status === 'APPROVED'
            ? `${pendingChange.shop.name} will appear in the marketplace and receive orders.`
            : `${pendingChange?.shop.name ?? 'This shop'} will be hidden from customers. The owner keeps dashboard access.`
        }
        confirmLabel={pendingChange?.status === 'APPROVED' ? 'Approve shop' : 'Suspend shop'}
        destructive={pendingChange?.status === 'SUSPENDED'}
        busy={updateStatus.isPending}
        onCancel={() => setPendingChange(null)}
        onConfirm={() => {
          if (pendingChange) updateStatus.mutate({ shop: pendingChange.shop, status: pendingChange.status });
        }}
      />

      {rejecting ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="reject-title" className="w-full max-w-md rounded-xl border bg-card p-5 shadow-xl">
            <h2 id="reject-title" className="text-base font-semibold">
              Reject {rejecting.name}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              The owner sees this reason in the dashboard. Be specific so they can fix the issue.
            </p>
            <div className="mt-4 space-y-2">
              <Label htmlFor="reason">Reason</Label>
              <textarea
                id="reason"
                rows={4}
                value={reason}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
                placeholder="For example: add the full shop address and a clear banner image."
                className="flex w-full rounded-lg border border-input bg-card px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {reason.trim().length === 0 ? (
                <p className="text-xs text-muted-foreground">A reason is required.</p>
              ) : null}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setRejecting(null)} disabled={updateStatus.isPending}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                isLoading={updateStatus.isPending}
                disabled={reason.trim().length === 0}
                onClick={() => updateStatus.mutate({ shop: rejecting, status: 'REJECTED', reason: reason.trim() })}
              >
                Reject shop
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
