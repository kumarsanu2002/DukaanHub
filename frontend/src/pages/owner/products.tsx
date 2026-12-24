import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ImageOff, Package, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { formatMoney, isPlanActive } from '@/lib/utils';
import type { Product } from '@/types/api';

export function OwnerProductsPage() {
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);
  const [toDelete, setToDelete] = useState<Product | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const query = useQuery({
    queryKey: ['owner-products', page, search, status],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), perPage: '10', status });
      if (search) params.set('search', search);
      return api.getPage<Product>(`/owner/products?${params.toString()}`);
    },
  });

  const shopQuery = useQuery({
    queryKey: ['owner-shop'],
    queryFn: () => api.get<{
      shop: {
        id: string;
        subscription: { status: string; plan: { name: string; productLimit: number | null } } | null;
      } | null;
    }>('/owner/shop'),
  });

  const remove = useMutation({
    mutationFn: (product: Product) => api.delete<void>(`/owner/products/${product.id}`),
    onSuccess: () => {
      toast.success('Product deleted');
      setToDelete(null);
      void queryClient.invalidateQueries({ queryKey: ['owner-products'] });
      void queryClient.invalidateQueries({ queryKey: ['owner-shop'] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'The product could not be deleted'),
  });

  const products = query.data?.items ?? [];
  const meta = query.data?.meta;
  const subscription = shopQuery.data?.shop?.subscription ?? null;
  const limit = isPlanActive(subscription) ? (subscription?.plan.productLimit ?? null) : null;
  const planName = subscription?.plan.name;
  const addBlocked = Boolean(shopQuery.data?.shop) && !isPlanActive(subscription);

  return (
    <>
      <PageHeading
        eyebrow="Catalogue"
        title="Products"
        description="Add what you sell, keep stock counts current and control what customers see."
        actions={
          addBlocked ? (
            <Button asChild>
              <Link to="/dashboard/subscription">Choose a plan</Link>
            </Button>
          ) : (
            <Button asChild>
              <Link to="/dashboard/products/new">
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add product
              </Link>
            </Button>
          )
        }
      />

      {addBlocked ? (
        <div className="mb-5 flex flex-wrap items-start gap-3 rounded-xl border border-warning/30 bg-warning/[0.06] p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">Choose a plan to add products</p>
            <p className="mt-0.5 text-muted-foreground">
              {subscription
                ? 'Your plan has ended. Renew it to add new products. Your existing products are safe.'
                : 'New products need an active subscription plan. Your shop goes live after approval and payment.'}
            </p>
          </div>
          <Button asChild size="sm" className="ml-auto shrink-0">
            <Link to="/dashboard/subscription">Choose a plan</Link>
          </Button>
        </div>
      ) : null}

      <Card>
        <CardContent className="pt-5">
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative w-full sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Search name or SKU"
                  className="pl-9"
                  aria-label="Search products"
                />
              </div>
              <div className="inline-flex rounded-lg border bg-card p-1" role="group" aria-label="Product status">
                {(['all', 'active', 'inactive'] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setStatus(value);
                      setPage(1);
                    }}
                    aria-pressed={status === value}
                    className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                      status === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {limit !== null ? `${meta?.total ?? 0} of ${limit} products on ${planName ?? 'your plan'}` : `${meta?.total ?? 0} products`}
            </p>
          </div>

          {query.isError ? (
            <ErrorState message="Your products could not be loaded." onRetry={() => void query.refetch()} />
          ) : query.isLoading ? (
            <div className="space-y-3 py-3">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="h-16 animate-pulse rounded-lg bg-muted/70" />
              ))}
            </div>
          ) : products.length === 0 ? (
            <EmptyState
              icon={Package}
              title={search ? 'No products match this search' : 'No products yet'}
              description={
                search
                  ? 'Try a different product name or SKU.'
                  : 'Add your first product with a price and stock count. You can add photos after.'
              }
              action={
                search ? (
                  <Button variant="outline" onClick={() => setSearchInput('')}>
                    Clear search
                  </Button>
                ) : addBlocked ? (
                  <Button asChild>
                    <Link to="/dashboard/subscription">Choose a plan</Link>
                  </Button>
                ) : (
                  <Button asChild>
                    <Link to="/dashboard/products/new">Add your first product</Link>
                  </Button>
                )
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="pb-2 font-medium">Product</th>
                    <th className="pb-2 font-medium">Price</th>
                    <th className="pb-2 font-medium">Stock</th>
                    <th className="pb-2 font-medium">Category</th>
                    <th className="pb-2 font-medium">Status</th>
                    <th className="pb-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {products.map((product) => (
                    <tr key={product.id}>
                      <td className="py-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                            {product.images[0] ? (
                              <img src={product.images[0].url} alt="" className="h-full w-full object-cover" loading="lazy" />
                            ) : (
                              <ImageOff className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                            )}
                          </span>
                          <div>
                            <p className="font-medium">{product.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {product.sku ? `SKU ${product.sku}` : product.slug}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3">
                        <p className="font-medium">{formatMoney(product.price)}</p>
                        {product.compareAtPrice ? (
                          <p className="text-xs text-muted-foreground line-through">{formatMoney(product.compareAtPrice)}</p>
                        ) : null}
                      </td>
                      <td className="py-3">
                        <span className={product.stockQuantity <= 5 ? 'font-medium text-destructive' : ''}>
                          {product.trackInventory ? product.stockQuantity : '—'}
                        </span>
                      </td>
                      <td className="py-3 text-muted-foreground">{product.category?.name ?? 'Uncategorised'}</td>
                      <td className="py-3">
                        <Badge variant={product.isActive ? 'success' : 'secondary'}>
                          {product.isActive ? 'Active' : 'Hidden'}
                        </Badge>
                      </td>
                      <td className="py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button asChild size="sm" variant="ghost">
                            <Link to={`/dashboard/products/${product.id}`}>
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </Link>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-destructive hover:bg-destructive/10"
                            onClick={() => setToDelete(product)}
                            aria-label={`Delete ${product.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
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

          {query.isFetching && !query.isLoading ? (
            <div className="mt-3 flex justify-center">
              <Spinner label="Updating" />
            </div>
          ) : null}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete this product?"
        description={
          toDelete
            ? `${toDelete.name} will be removed from your catalogue. Old orders keep their own copy of the product details.`
            : undefined
        }
        confirmLabel="Delete product"
        destructive
        busy={remove.isPending}
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          if (toDelete) remove.mutate(toDelete);
        }}
      />
    </>
  );
}
