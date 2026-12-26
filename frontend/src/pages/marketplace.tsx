import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LocateFixed, MapPin, Search, Sparkles, Store, X } from 'lucide-react';
import { toast } from 'sonner';
import { ShopCard } from '@/components/shop-card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { api } from '@/lib/api';
import { usePageMeta } from '@/lib/seo';
import { cn } from '@/lib/utils';
import type { DiscoveryShop, MarketplaceCategory, MarketplaceCity } from '@/types/api';

type Location = { lat: number; lng: number };

export function MarketplacePage() {
  usePageMeta({
    title: 'Marketplace – Local shops | DukaanHub',
    description: 'Browse local shops on DukaanHub. Find products, compare shops and pay the shop directly by UPI.',
    path: '/marketplace',
  });

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [city, setCity] = useState('');
  const [location, setLocation] = useState<Location | null>(null);
  const [radiusKm, setRadiusKm] = useState(5);
  const [locating, setLocating] = useState(false);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const categoriesQuery = useQuery({
    queryKey: ['marketplace-categories'],
    queryFn: () => api.get<MarketplaceCategory[]>('/marketplace/categories'),
  });
  const citiesQuery = useQuery({
    queryKey: ['marketplace-cities'],
    queryFn: () => api.get<MarketplaceCity[]>('/marketplace/cities'),
  });

  const shopsQuery = useQuery({
    queryKey: ['marketplace-shops', search, category, city, location, radiusKm, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), perPage: '12', sort: 'recommended' });
      if (search) params.set('q', search);
      if (category) params.set('category', category);
      if (city) params.set('city', city);
      if (location) {
        params.set('lat', String(location.lat));
        params.set('lng', String(location.lng));
        params.set('radiusKm', String(radiusKm));
      }
      return api.getPage<DiscoveryShop>(`/marketplace/shops?${params.toString()}`);
    },
  });

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      toast.error('This browser cannot share your location');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({ lat: position.coords.latitude, lng: position.coords.longitude });
        setPage(1);
        setLocating(false);
      },
      () => {
        setLocating(false);
        toast.error('Location permission was not granted. You can still filter by city.');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
    );
  };

  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setCategory(null);
    setCity('');
    setLocation(null);
    setPage(1);
  };

  const hasFilters = Boolean(search || category || city || location);
  const shops = shopsQuery.data?.items ?? [];
  const meta = shopsQuery.data?.meta;

  return (
    <>
      <section className="relative overflow-hidden border-b bg-gradient-to-b from-primary/[0.07] to-background">
        <div className="pointer-events-none absolute inset-0 grid-hairline opacity-40" aria-hidden="true" />
        <div className="container relative py-10 sm:py-14">
          <Badge variant="outline" className="gap-1.5 border-primary/25 bg-card">
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Marketplace
          </Badge>
          <h1 className="mt-4 max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            Find a good shop near you
          </h1>
          <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
            Search approved local shops by name, category or distance. Every shop has its own storefront and takes
            payment directly through UPI.
          </p>

          <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search shops, for example “fashion” or “masala”"
                className="h-11 bg-card pl-9"
                aria-label="Search shops"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <MapPin
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <select
                  value={city}
                  onChange={(event) => {
                    setCity(event.target.value);
                    setPage(1);
                  }}
                  className="h-11 min-w-[10rem] appearance-none rounded-lg border border-input bg-card pl-9 pr-8 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label="Filter by city"
                >
                  <option value="">All cities</option>
                  {citiesQuery.data?.map((entry) => (
                    <option key={entry.city} value={entry.city}>
                      {entry.city} ({entry.shopCount})
                    </option>
                  ))}
                </select>
              </div>
              <Button
                variant={location ? 'default' : 'outline'}
                className="h-11"
                onClick={
                  location
                    ? () => {
                        setLocation(null);
                        setPage(1);
                      }
                    : useMyLocation
                }
                isLoading={locating}
              >
                {location ? <X className="h-4 w-4" aria-hidden="true" /> : <LocateFixed className="h-4 w-4" aria-hidden="true" />}
                {location ? 'Clear nearby' : 'Use my location'}
              </Button>
            </div>
          </div>

          {location ? (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>Showing shops near you within</span>
              <div className="inline-flex rounded-lg border bg-card p-0.5" role="group" aria-label="Search radius">
                {[2, 5, 10, 25].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setRadiusKm(value);
                      setPage(1);
                    }}
                    aria-pressed={radiusKm === value}
                    className={cn(
                      'rounded-md px-2.5 py-1 font-medium transition-colors',
                      radiusKm === value ? 'bg-primary text-primary-foreground' : 'hover:text-foreground',
                    )}
                  >
                    {value} km
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-5 flex gap-2 overflow-x-auto pb-1" aria-label="Shop categories">
            <button
              type="button"
              onClick={() => {
                setCategory(null);
                setPage(1);
              }}
              className={cn(
                'shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
                category === null
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'bg-card text-muted-foreground hover:text-foreground',
              )}
            >
              All categories
            </button>
            {categoriesQuery.data?.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => {
                  setCategory(entry.slug);
                  setPage(1);
                }}
                className={cn(
                  'shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
                  category === entry.slug
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-card text-muted-foreground hover:text-foreground',
                )}
              >
                {entry.name}
                {typeof entry.shopCount === 'number' ? (
                  <span className="ml-1.5 text-[11px] opacity-70">{entry.shopCount}</span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="container py-8 sm:py-10">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              {hasFilters ? 'Search results' : 'Shops on DukaanHub'}
            </h2>
            <p className="text-sm text-muted-foreground">
              {shopsQuery.isLoading
                ? 'Looking for shops…'
                : `${meta?.total ?? 0} shop${meta?.total === 1 ? '' : 's'} found`}
              {location ? ` within ${radiusKm} km` : ''}
            </p>
          </div>
          {hasFilters ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="h-4 w-4" aria-hidden="true" />
              Clear filters
            </Button>
          ) : null}
        </div>

        {shopsQuery.isError ? (
          <ErrorState
            message="The shop list could not be loaded."
            onRetry={() => void shopsQuery.refetch()}
          />
        ) : null}

        {shopsQuery.isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Card key={index} className="h-[320px] animate-pulse bg-muted/40" aria-hidden="true" />
            ))}
          </div>
        ) : null}

        {!shopsQuery.isLoading && !shopsQuery.isError && shops.length === 0 ? (
          <EmptyState
            icon={Store}
            title="No shops match these filters"
            description={
              location
                ? 'Try a larger radius, another category or all cities.'
                : 'Try another category, city or search word.'
            }
            action={
              hasFilters ? (
                <Button variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : null}

        {shops.length > 0 ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {shops.map((shop) => (
              <ShopCard key={shop.id} shop={shop} />
            ))}
          </div>
        ) : null}

        {meta && meta.totalPages > 1 ? (
          <div className="mt-8 flex items-center justify-between border-t pt-5">
            <p className="text-sm text-muted-foreground">
              Page {meta.page} of {meta.totalPages}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= meta.totalPages}
                onClick={() => setPage((current) => current + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}

        <div className="mt-10 rounded-xl border bg-card p-5 sm:flex sm:items-center sm:justify-between sm:gap-6">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Store className="h-4 w-4 text-primary" aria-hidden="true" />
              Do you run a local shop?
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Get a storefront and a place in this marketplace. No commission on orders.
            </p>
          </div>
          <Button asChild variant="outline" className="mt-4 shrink-0 sm:mt-0">
            <a href="/register?accountType=SHOP_OWNER">List your shop</a>
          </Button>
        </div>
      </section>
    </>
  );
}
