import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BadgeIndianRupee,
  CircleDollarSign,
  Clock3,
  ReceiptText,
  Store,
  Users,
} from 'lucide-react';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { StatCard } from '@/components/ui/stat-card';
import { api } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/utils';
import type { AdminAnalytics, AdminDashboardData } from '@/types/api';

function AdminAnalyticsSection() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-analytics', 30],
    queryFn: () => api.get<AdminAnalytics>('/admin/analytics/overview?days=30'),
  });

  if (isError) {
    return <ErrorState message="Platform analytics could not be loaded." onRetry={() => void refetch()} />;
  }
  if (isLoading || !data) {
    return <div className="h-48 animate-pulse rounded-xl border bg-muted/60" aria-hidden="true" />;
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Marketplace sales"
          value={formatMoney(data.gmv.total)}
          icon={BadgeIndianRupee}
          tone="success"
          hint={
            data.gmv.changePercent === null
              ? `${data.gmv.paidOrders} paid order${data.gmv.paidOrders === 1 ? '' : 's'} · no sales in the previous 30 days`
              : `${data.gmv.paidOrders} paid order${data.gmv.paidOrders === 1 ? '' : 's'} · ${data.gmv.changePercent >= 0 ? '+' : ''}${data.gmv.changePercent}% on the previous 30 days`
          }
        />
        <StatCard
          label="Plan revenue"
          value={formatMoney(data.subscriptionRevenue.total)}
          icon={CircleDollarSign}
          hint={`${data.subscriptionRevenue.approvedPayments} approved payment${data.subscriptionRevenue.approvedPayments === 1 ? '' : 's'} in 30 days`}
        />
        <StatCard label="New customers" value={data.users.new} icon={Users} hint={`${data.users.total} accounts in total`} />
        <StatCard label="New shops" value={data.shops.new} icon={Store} hint={`${data.shops.total} shops in total`} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Top shops by sales</CardTitle>
            <CardDescription>Paid, non-cancelled orders in the last 30 days.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.topShops.length === 0 ? (
              <EmptyState icon={Store} title="No paid sales yet" description="Shops with paid orders will appear here." />
            ) : (
              <ul className="space-y-2.5">
                {data.topShops.map((shop, index) => (
                  <li key={shop.shopId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium">{index + 1}</span>
                      <span className="min-w-0">
                        <Link to={`/admin/shops/${shop.shopId}`} className="font-medium hover:underline">
                          {shop.name}
                        </Link>
                        <span className="block text-xs text-muted-foreground">{shop.city ?? 'No city'} · {shop.paidOrders} paid order{shop.paidOrders === 1 ? '' : 's'}</span>
                      </span>
                    </span>
                    <span className="font-medium">{formatMoney(shop.sales)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Active plans</CardTitle>
            <CardDescription>Shops on a verified paid plan, grouped by plan.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.planMix.length === 0 ? (
              <EmptyState icon={CircleDollarSign} title="No active plans" description="Approved plan payments will show here." />
            ) : (
              <ul className="space-y-2 text-sm">
                {data.planMix.map((plan) => (
                  <li key={plan.planId} className="flex items-center justify-between rounded-lg border px-3 py-2">
                    <span className="font-medium">{plan.name}</span>
                    <span className="text-muted-foreground">{plan.shops} shop{plan.shops === 1 ? '' : 's'}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

const statusVariant: Record<string, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  APPROVED: 'success',
  PENDING: 'warning',
  REJECTED: 'destructive',
  SUSPENDED: 'secondary',
};

function titleCase(value: string) {
  return value
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function AdminOverviewPage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => api.get<AdminDashboardData>('/admin/dashboard'),
  });

  const totalOrders = data?.ordersByStatus.reduce((sum, row) => sum + row.count, 0) ?? 0;
  const maxOrders = Math.max(1, ...(data?.ordersByStatus.map((row) => row.count) ?? [1]));

  return (
    <>
      <PageHeading
        eyebrow="Admin console"
        title="Platform overview"
        description="Live counts from the platform database. Every admin action is written to the audit log."
        actions={
          <Button asChild variant="outline">
            <Link to="/admin/users">Manage users</Link>
          </Button>
        }
      />

      {isError ? <ErrorState message="Platform statistics could not be loaded." onRetry={() => void refetch()} /> : null}

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-[116px] animate-pulse rounded-xl border bg-muted/60" />
          ))}
        </div>
      ) : data ? (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Total users" value={data.users} icon={Users} hint="Active and inactive accounts" />
            <StatCard label="Registered shops" value={data.shops} icon={Store} hint="Not deleted" />
            <StatCard
              label="Pending approvals"
              value={data.pendingShops}
              icon={Clock3}
              tone="warning"
              hint="Shops waiting for review"
            />
            <StatCard
              label="Subscription revenue"
              value={formatMoney(data.subscriptionRevenue30d)}
              icon={BadgeIndianRupee}
              tone="success"
              hint="Verified in the last 30 days"
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
            <Card>
              <CardHeader>
                <CardTitle>Orders in the last 30 days</CardTitle>
                <CardDescription>
                  {totalOrders} order{totalOrders === 1 ? '' : 's'} across all shops, grouped by status.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {totalOrders === 0 ? (
                  <EmptyState
                    icon={ReceiptText}
                    title="No orders yet"
                    description="Orders placed through the marketplace will appear here once checkout is live."
                  />
                ) : (
                  <ul className="space-y-3">
                    {data.ordersByStatus.map((row) => (
                      <li key={row.status} className="grid grid-cols-[130px_1fr_40px] items-center gap-3 text-sm">
                        <span className="text-muted-foreground">{titleCase(row.status)}</span>
                        <span className="h-2 overflow-hidden rounded-full bg-muted">
                          <span
                            className="block h-full rounded-full bg-primary"
                            style={{ width: `${Math.max(4, (row.count / maxOrders) * 100)}%` }}
                          />
                        </span>
                        <span className="text-right font-medium">{row.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <div className="space-y-5">
              <Card>
                <CardHeader>
                  <CardTitle>Active subscriptions</CardTitle>
                </CardHeader>
                <CardContent className="flex items-center gap-4">
                  <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <CircleDollarSign className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-2xl font-semibold">{data.activeSubscriptions}</p>
                    <p className="text-xs text-muted-foreground">Shops on a verified paid plan</p>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Marketplace supply</CardTitle>
                  <CardDescription>Approval queue is the first thing to clear each day.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Approved shops</span>
                    <span className="font-medium">{Math.max(0, data.shops - data.pendingShops)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Awaiting review</span>
                    <Badge variant={data.pendingShops > 0 ? 'warning' : 'secondary'}>{data.pendingShops}</Badge>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>

          <AdminAnalyticsSection />

          <Card>
            <CardHeader>
              <CardTitle>Recently registered shops</CardTitle>
              <CardDescription>The five newest shops on the platform.</CardDescription>
            </CardHeader>
            <CardContent>
              {data.recentShops.length === 0 ? (
                <EmptyState
                  icon={Store}
                  title="No shops yet"
                  description="Shop registrations will show up here for approval."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                        <th className="pb-2 font-medium">Shop</th>
                        <th className="pb-2 font-medium">Owner</th>
                        <th className="pb-2 font-medium">City</th>
                        <th className="pb-2 font-medium">Registered</th>
                        <th className="pb-2 text-right font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.recentShops.map((shop) => (
                        <tr key={shop.id}>
                          <td className="py-3">
                            <p className="font-medium">{shop.name}</p>
                            <p className="text-xs text-muted-foreground">/shop/{shop.slug}</p>
                          </td>
                          <td className="py-3">
                            <p>{shop.owner.fullName}</p>
                            <p className="text-xs text-muted-foreground">{shop.owner.email}</p>
                          </td>
                          <td className="py-3 text-muted-foreground">{shop.city ?? '—'}</td>
                          <td className="py-3 text-muted-foreground">{formatDate(shop.createdAt)}</td>
                          <td className="py-3 text-right">
                            <Badge variant={statusVariant[shop.status] ?? 'secondary'}>{shop.status}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </>
  );
}
