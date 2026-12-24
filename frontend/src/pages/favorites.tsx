import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart, MapPin, Star, Store } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeading } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';

type FavoriteItem = {
  shopId: string;
  savedAt: string;
  shop: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    bannerUrl: string | null;
    city: string | null;
    kind: 'SHOP' | 'CLINIC' | 'SALON';
    ratingAvg: number;
    ratingCount: number;
  };
};

export function FavoritesPage() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['favorites'], queryFn: () => api.get<FavoriteItem[]>('/favorites') });
  const remove = useMutation({
    mutationFn: (shopId: string) => api.delete(`/favorites/${shopId}`),
    onSuccess: () => {
      toast.success('Removed from favourites');
      void queryClient.invalidateQueries({ queryKey: ['favorites'] });
    },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'Could not remove the shop'),
  });

  if (query.isError) {
    return (
      <>
        <PageHeading title="Saved shops" />
        <ErrorState message="Your saved shops could not be loaded." onRetry={() => void query.refetch()} />
      </>
    );
  }

  const items = query.data ?? [];
  return (
    <>
      <PageHeading eyebrow="My account" title="Saved shops" description="Shops you want to visit again." />
      {query.isLoading ? (
        <div className="h-48 animate-pulse rounded-xl border bg-muted/40" aria-hidden="true" />
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <EmptyState
              icon={Heart}
              title="No saved shops yet"
              description="Open a shop page and tap Save to keep it here."
              action={<Button asChild><Link to="/marketplace">Find shops</Link></Button>}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <Card key={item.shopId} className="overflow-hidden">
              <Link to={`/shop/${item.shop.slug}`} className="flex items-center gap-3 border-b p-4 hover:bg-muted/40">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                  {item.shop.logoUrl ? (
                    <img src={item.shop.logoUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <Store className="h-5 w-5 text-primary" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{item.shop.name}</p>
                  <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                    <MapPin className="h-3 w-3" aria-hidden="true" /> {item.shop.city ?? 'Location not added'}
                  </p>
                </div>
              </Link>
              <CardContent className="flex items-center justify-between gap-2 p-4 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Star className="h-3 w-3 fill-warning text-warning" aria-hidden="true" />
                  {item.shop.ratingCount > 0 ? `${item.shop.ratingAvg.toFixed(1)} (${item.shop.ratingCount})` : 'New'}
                </span>
                <div className="flex items-center gap-2">
                  {item.shop.kind === 'CLINIC' ? <Badge variant="outline">Clinic</Badge> : null}
                  {item.shop.kind === 'SALON' ? <Badge variant="outline">Salon</Badge> : null}
                  <Button size="sm" variant="ghost" isLoading={remove.isPending && remove.variables === item.shopId} onClick={() => remove.mutate(item.shopId)}>
                    Remove
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

