import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, IndianRupee, Package, Repeat, ShoppingBag, TrendingDown, TrendingUp, UserPlus, Users } from 'lucide-react';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { StatCard } from '@/components/ui/stat-card';
import { api } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/utils';
import type {
  AnalyticsSalesSeries,
  OwnerAnalyticsOverview,
  OwnerCustomerInsights,
  OwnerTopProducts,
} from '@/types/api';

const ranges = [7, 30, 90] as const;

function shortDay(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date);
}

function statusLabel(status: string) {
  return status
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function ChangeHint({ value }: { value: number | null }) {
  if (value === null) return <>No paid sales in the previous period</>;
  return (
    <span className="inline-flex items-center gap-1">
      {value >= 0 ? (
        <TrendingUp className="h-3 w-3" aria-hidden="true" />
      ) : (
        <TrendingDown className="h-3 w-3" aria-hidden="true" />
      )}
      {Math.abs(value)}% {value >= 0 ? 'up' : 'down'} on the previous period
    </span>
  );
}

export function OwnerAnalyticsPage() {
  const [days, setDays] = useState<(typeof ranges)[number]>(30);

  const overviewQuery = useQuery({
    queryKey: ['owner-analytics', 'overview', days],
    queryFn: () => api.get<OwnerAnalyticsOverview>(`/owner/analytics/overview?days=${days}`),
  });
  const salesQuery = useQuery({
    queryKey: ['owner-analytics', 'sales', days],
    queryFn: () => api.get<AnalyticsSalesSeries>(`/owner/analytics/sales?days=${days}`),
  });
  const productsQuery = useQuery({
    queryKey: ['owner-analytics', 'products', days],
    queryFn: () => api.get<OwnerTopProducts>(`/owner/analytics/products?days=${days}&limit=5`),
  });
  const customersQuery = useQuery({
    queryKey: ['owner-analytics', 'customers', days],
    queryFn: () => api.get<OwnerCustomerInsights>(`/owner/analytics/customers?days=${days}&limit=5`),
  });

  const overview = overviewQuery.data;
  const series = salesQuery.data?.points ?? [];
  const maxSales = Math.max(1, ...series.map((point) => point.sales));
  const topProducts = productsQuery.data?.items ?? [];
  const maxProductRevenue = Math.max(1, ...topProducts.map((item) => item.revenue));
  const insights = customersQuery.data;
  const byStatus = overview?.orders.byStatus ?? [];
  const maxStatus = Math.max(1, ...byStatus.map((row) => row.count));
  const labelEvery = days === 7 ? 1 : days === 30 ? 5 : 15;

  return (
    <>
      <PageHeading
        eyebrow="Analytics"
        title="Sales and customers"
        description="Numbers from your own orders. Sales count only paid orders that were not cancelled or rejected."
        actions={
          <div className="inline-flex rounded-lg border p-0.5" role="group" aria-label="Date range">
            {ranges.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={days === value}
                onClick={() => setDays(value)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  days === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
                }`}
              >
                {value} days
              </button>
            ))}
          </div>
        }
      />

      {overviewQuery.isError ? (
        <ErrorState message="Your analytics could not be loaded." onRetry={() => void overviewQuery.refetch()} />
      ) : overviewQuery.isLoading || !overview ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-[116px] animate-pulse rounded-xl border bg-muted/60" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Paid sales"
              value={formatMoney(overview.sales.total)}
              icon={IndianRupee}
              tone="success"
              hint={<ChangeHint value={overview.sales.changePercent} />}
            />
            <StatCard
              label="Paid orders"
              value={overview.sales.paidOrders}
              icon={ShoppingBag}
              hint={`${overview.orders.placed} order${overview.orders.placed === 1 ? '' : 's'} placed in this period`}
            />
            <StatCard
              label="Average order value"
              value={formatMoney(overview.sales.averageOrderValue)}
              icon={BarChart3}
              hint="Paid sales divided by paid orders"
            />
            <StatCard
              label="Repeat customers"
              value={`${overview.customers.repeatRate}%`}
              icon={Repeat}
              hint={`${overview.customers.repeatCustomers} of ${overview.customers.totalCustomers} customer${overview.customers.totalCustomers === 1 ? '' : 's'}`}
            />
          </div>

          {overview.orders.pendingPaymentCount > 0 ? (
            <p className="mt-4 rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning">
              {overview.orders.pendingPaymentCount} order{overview.orders.pendingPaymentCount === 1 ? '' : 's'} worth{' '}
              {formatMoney(overview.orders.pendingPaymentAmount)} wait for payment checks. They are not in paid sales yet.
            </p>
          ) : null}
        </>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Paid sales per day</CardTitle>
            <CardDescription>Paid sales in the last {days} days. Hover or focus a bar for its amount.</CardDescription>
          </CardHeader>
          <CardContent>
            {salesQuery.isError ? (
              <ErrorState message="The sales chart could not be loaded." onRetry={() => void salesQuery.refetch()} />
            ) : salesQuery.isLoading ? (
              <div className="h-44 animate-pulse rounded-lg bg-muted/60" />
            ) : series.every((point) => point.sales === 0) ? (
              <EmptyState title="No paid sales yet" description="Paid orders in this period will fill the chart." icon={BarChart3} />
            ) : (
              <div>
                <div className="flex h-44 items-end gap-[3px]" role="img" aria-label={`Paid sales per day for the last ${days} days`}>
                  {series.map((point, index) => (
                    <div
                      key={point.date}
                      tabIndex={0}
                      title={`${formatDate(point.date)}: ${formatMoney(point.sales)} · ${point.orders} order${point.orders === 1 ? '' : 's'}`}
                      aria-label={`${formatDate(point.date)}: ${formatMoney(point.sales)}`}
                      className="group flex h-full flex-1 items-end outline-none"
                    >
                      <span
                        className={`block w-full rounded-t transition-colors ${
                          point.sales > 0 ? 'bg-primary group-hover:bg-primary/80 group-focus:bg-primary/80' : 'bg-muted'
                        }`}
                        style={{ height: point.sales > 0 ? `${Math.max(3, (point.sales / maxSales) * 100)}%` : '2px' }}
                        data-testid={index === series.length - 1 ? 'latest-bar' : undefined}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex justify-between text-[11px] text-muted-foreground">
                  {series.map((point, index) =>
                    index % labelEvery === 0 || index === series.length - 1 ? (
                      <span key={point.date}>{shortDay(point.date)}</span>
                    ) : null,
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top products</CardTitle>
            <CardDescription>Best sellers by paid revenue in this period.</CardDescription>
          </CardHeader>
          <CardContent>
            {productsQuery.isError ? (
              <ErrorState message="Top products could not be loaded." onRetry={() => void productsQuery.refetch()} />
            ) : productsQuery.isLoading ? (
              <div className="h-40 animate-pulse rounded-lg bg-muted/60" />
            ) : topProducts.length === 0 ? (
              <EmptyState title="No product sales yet" description="Paid orders with items will show the best sellers here." icon={Package} />
            ) : (
              <ul className="space-y-3">
                {topProducts.map((item, index) => (
                  <li key={`${item.productId ?? item.name}-${index}`}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="truncate font-medium">{item.name}</span>
                      <span className="shrink-0 text-muted-foreground">
                        {item.units} sold · {formatMoney(item.revenue)}
                      </span>
                    </div>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{ width: `${Math.max(4, (item.revenue / maxProductRevenue) * 100)}%` }}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader>
            <CardTitle>Orders by status</CardTitle>
            <CardDescription>All orders placed in this period, including unpaid ones.</CardDescription>
          </CardHeader>
          <CardContent>
            {overviewQuery.isLoading ? (
              <div className="h-36 animate-pulse rounded-lg bg-muted/60" />
            ) : byStatus.length === 0 ? (
              <EmptyState title="No orders in this period" description="New orders will show here." icon={ShoppingBag} />
            ) : (
              <ul className="space-y-2.5">
                {byStatus.map((row) => (
                  <li key={row.status} className="grid grid-cols-[128px_1fr_32px] items-center gap-3 text-sm">
                    <span className="text-muted-foreground">{statusLabel(row.status)}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(4, (row.count / maxStatus) * 100)}%` }} />
                    </span>
                    <span className="text-right font-medium">{row.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Customer insights</CardTitle>
            <CardDescription>
              People who placed an order with your shop. A customer is “lapsed” after {insights?.lapsedAfterDays ?? 60} days
              with no order.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {customersQuery.isError ? (
              <ErrorState message="Customer insights could not be loaded." onRetry={() => void customersQuery.refetch()} />
            ) : customersQuery.isLoading || !insights ? (
              <div className="h-44 animate-pulse rounded-lg bg-muted/60" />
            ) : insights.summary.totalCustomers === 0 ? (
              <EmptyState title="No customers yet" description="Customer insights start with your first order." icon={Users} />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div className="rounded-lg border p-3">
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Users className="h-3.5 w-3.5" aria-hidden="true" /> Customers
                    </p>
                    <p className="mt-1 text-lg font-semibold">{insights.summary.totalCustomers}</p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <UserPlus className="h-3.5 w-3.5" aria-hidden="true" /> New
                    </p>
                    <p className="mt-1 text-lg font-semibold">{insights.summary.newCustomers}</p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Repeat className="h-3.5 w-3.5" aria-hidden="true" /> Repeat
                    </p>
                    <p className="mt-1 text-lg font-semibold">{insights.summary.repeatCustomers}</p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Average spend</p>
                    <p className="mt-1 text-lg font-semibold">{formatMoney(insights.summary.averageSpend)}</p>
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-sm font-medium">Top customers</p>
                  {insights.topCustomers.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No paid customers yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[420px] text-sm">
                        <thead>
                          <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                            <th className="pb-1.5 font-medium">Customer</th>
                            <th className="pb-1.5 text-right font-medium">Orders</th>
                            <th className="pb-1.5 text-right font-medium">Paid spend</th>
                            <th className="pb-1.5 text-right font-medium">Last order</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {insights.topCustomers.map((row) => (
                            <tr key={row.id}>
                              <td className="py-2">
                                <p className="font-medium">{row.fullName}</p>
                                <p className="text-xs text-muted-foreground">{row.email}</p>
                              </td>
                              <td className="py-2 text-right">
                                {row.orders} {row.isRepeat ? <Badge variant="success">Repeat</Badge> : null}
                              </td>
                              <td className="py-2 text-right font-medium">{formatMoney(row.paidSpend)}</td>
                              <td className="py-2 text-right text-muted-foreground">{formatDate(row.lastOrderAt)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {insights.lapsedCustomers.length > 0 ? (
                  <div>
                    <p className="mb-2 text-sm font-medium">Customers to win back</p>
                    <ul className="space-y-1.5 text-sm">
                      {insights.lapsedCustomers.map((row) => (
                        <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
                          <span>
                            <span className="font-medium">{row.fullName}</span>{' '}
                            <span className="text-xs text-muted-foreground">{row.email}</span>
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {row.orders} order{row.orders === 1 ? '' : 's'} · last {row.daysSinceLastOrder} days ago ·{' '}
                            {formatMoney(row.paidSpend)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">No lapsed customers right now.</p>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
