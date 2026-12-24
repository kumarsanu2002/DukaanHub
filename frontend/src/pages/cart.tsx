import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Minus, Package, Plus, ShoppingBag, Store, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { formatMoney } from '@/lib/utils';
import type { Cart } from '@/types/api';

export function CartPage() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['cart'],
    queryFn: () => api.get<Cart>('/cart'),
  });

  const setCart = (cart: Cart) => queryClient.setQueryData(['cart'], cart);
  const fail = (error: unknown) =>
    toast.error(error instanceof ApiError ? error.message : 'The cart could not be updated');

  const update = useMutation({
    mutationFn: ({ itemId, quantity }: { itemId: string; quantity: number }) =>
      api.patch<Cart>(`/cart/items/${itemId}`, { quantity }),
    onSuccess: setCart,
    onError: fail,
  });

  const remove = useMutation({
    mutationFn: (itemId: string) => api.delete<Cart>(`/cart/items/${itemId}`),
    onSuccess: setCart,
    onError: fail,
  });

  const clear = useMutation({
    mutationFn: () => api.delete<void>('/cart'),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      toast.success('Cart cleared');
    },
    onError: fail,
  });

  if (query.isError) {
    return (
      <div className="container py-16">
        <ErrorState message="Your cart could not be loaded." onRetry={() => void query.refetch()} />
      </div>
    );
  }

  if (query.isLoading) {
    return (
      <div className="container py-12" aria-hidden="true">
        <div className="h-8 w-40 animate-pulse rounded bg-muted/60" />
        <div className="mt-6 grid gap-5 lg:grid-cols-[1.4fr_0.6fr]">
          <div className="h-64 animate-pulse rounded-xl border bg-muted/40" />
          <div className="h-56 animate-pulse rounded-xl border bg-muted/40" />
        </div>
      </div>
    );
  }

  const cart = query.data;
  if (!cart || cart.items.length === 0) {
    return (
      <div className="container py-16">
        <EmptyState
          icon={ShoppingBag}
          title="Your cart is empty"
          description="Browse the marketplace and add products from a local shop."
          action={
            <Button asChild>
              <Link to="/marketplace">Find a shop</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const busy = update.isPending || remove.isPending || clear.isPending;

  return (
    <div className="container py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Cart</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Your cart</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {cart.totals.itemCount} item{cart.totals.itemCount === 1 ? '' : 's'} from {cart.shop?.name ?? 'a shop'}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => clear.mutate()} isLoading={clear.isPending} disabled={busy}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Clear cart
        </Button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_0.6fr] lg:items-start">
        <Card>
          <CardContent className="divide-y pt-5">
            {cart.shop ? (
              <div className="flex items-center gap-2 pb-4 text-sm">
                <Store className="h-4 w-4 text-primary" aria-hidden="true" />
                <Link to={`/shop/${cart.shop.slug}`} className="font-medium hover:underline">
                  {cart.shop.name}
                </Link>
                <Badge variant="outline">One shop per order</Badge>
              </div>
            ) : null}

            {cart.items.map((item) => (
              <div key={item.id} className="flex gap-3 py-4">
                <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                  {item.imageUrl ? (
                    <img src={item.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <Package className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{item.name}</p>
                      <p className="text-xs text-muted-foreground">{formatMoney(item.unitPrice)} each</p>
                      {!item.available ? (
                        <p className="mt-1 text-xs font-medium text-destructive">This product is no longer available</p>
                      ) : null}
                    </div>
                    <p className="font-semibold">{formatMoney(item.lineTotal)}</p>
                  </div>

                  <div className="mt-3 flex items-center gap-3">
                    <div className="inline-flex items-center rounded-lg border">
                      <button
                        type="button"
                        className="flex h-8 w-8 items-center justify-center rounded-l-lg hover:bg-muted disabled:opacity-50"
                        aria-label={`Decrease quantity of ${item.name}`}
                        disabled={busy || item.quantity <= 1}
                        onClick={() => update.mutate({ itemId: item.id, quantity: item.quantity - 1 })}
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <span className="w-9 text-center text-sm font-medium" aria-live="polite">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        className="flex h-8 w-8 items-center justify-center rounded-r-lg hover:bg-muted disabled:opacity-50"
                        aria-label={`Increase quantity of ${item.name}`}
                        disabled={busy || (item.trackInventory && item.quantity >= item.stockQuantity)}
                        onClick={() => update.mutate({ itemId: item.id, quantity: item.quantity + 1 })}
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    {item.trackInventory && item.stockQuantity <= 5 ? (
                      <span className="text-xs text-muted-foreground">{item.stockQuantity} left</span>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="ml-auto text-destructive hover:bg-destructive/10"
                      onClick={() => remove.mutate(item.id)}
                      disabled={busy}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:sticky lg:top-24">
          <CardContent className="space-y-3 pt-5 text-sm">
            <h2 className="font-semibold">Order summary</h2>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span>{formatMoney(cart.totals.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Tax</span>
              <span>{formatMoney(cart.totals.taxTotal)}</span>
            </div>
            <p className="text-xs text-muted-foreground">Delivery is added at checkout.</p>
            <div className="flex justify-between border-t pt-3 text-base font-semibold">
              <span>Total</span>
              <span>{formatMoney(cart.totals.total)}</span>
            </div>

            {cart.totals.minOrderShortfall > 0 ? (
              <p className="rounded-lg border border-warning/30 bg-warning/[0.06] p-3 text-xs">
                Add {formatMoney(cart.totals.minOrderShortfall)} more. This shop needs a minimum order of{' '}
                {formatMoney(cart.totals.minOrderAmount)}.
              </p>
            ) : null}

            {cart.items.some((item) => !item.available) ? (
              <p className="rounded-lg border border-destructive/30 bg-destructive/[0.04] p-3 text-xs text-destructive">
                Remove the unavailable items to continue.
              </p>
            ) : null}

            <Button asChild size="lg" className="w-full" disabled={cart.totals.minOrderShortfall > 0}>
              <Link
                to="/checkout"
                aria-disabled={cart.totals.minOrderShortfall > 0}
                className={cart.totals.minOrderShortfall > 0 ? 'pointer-events-none opacity-60' : undefined}
              >
                Continue to checkout
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
