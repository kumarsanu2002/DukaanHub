import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ShoppingBag } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import type { Cart } from '@/types/api';

/** Header cart shortcut. The count comes from the real cart in the database. */
export function CartLink() {
  const { status } = useAuthStore();
  const query = useQuery({
    queryKey: ['cart'],
    queryFn: () => api.get<Cart>('/cart'),
    enabled: status === 'authenticated',
    staleTime: 15_000,
  });

  const count = query.data?.totals.itemCount ?? 0;

  return (
    <Link
      to="/cart"
      className="relative inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium hover:bg-muted"
      aria-label={count > 0 ? `Cart, ${count} items` : 'Cart'}
    >
      <ShoppingBag className="h-4 w-4" aria-hidden="true" />
      <span className="hidden sm:inline">Cart</span>
      {count > 0 ? (
        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
          {count}
        </span>
      ) : null}
    </Link>
  );
}
