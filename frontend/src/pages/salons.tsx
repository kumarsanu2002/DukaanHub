import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, CalendarClock, MapPin, Scissors, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { api } from '@/lib/api';
import { usePageMeta } from '@/lib/seo';
import type { MarketplaceCity, PublicClinic } from '@/types/api';

export function SalonsPage() {
  usePageMeta({
    title: 'Salons – Book a stylist | DukaanHub',
    description: 'Find local salons on DukaanHub. See services, prices, open time slots and book an appointment.',
    path: '/salons',
  });

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [serviceType, setServiceType] = useState('');
  const [city, setCity] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const citiesQuery = useQuery({
    queryKey: ['marketplace-cities'],
    queryFn: () => api.get<MarketplaceCity[]>('/marketplace/cities'),
  });

  const query = useQuery({
    queryKey: ['salons', search, serviceType, city, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), perPage: '12' });
      if (search) params.set('q', search);
      if (serviceType.trim()) params.set('specialty', serviceType.trim());
      if (city) params.set('city', city);
      return api.getPage<PublicClinic>(`/salons?${params.toString()}`);
    },
  });

  const salons = query.data?.items ?? [];
  const meta = query.data?.meta;
  const hasFilters = Boolean(search || serviceType.trim() || city);

  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setServiceType('');
    setCity('');
    setPage(1);
  };

  return (
    <>
      <section className="border-b bg-gradient-to-b from-primary/[0.07] to-background">
        <div className="container py-10 sm:py-14">
          <Badge variant="outline" className="gap-1.5 border-primary/25 bg-card">
            <Scissors className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Salons &amp; appointments
          </Badge>
          <h1 className="mt-4 max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl">Book a salon near you</h1>
          <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
            Find approved salons, pick one or more services, then reserve an open time slot.
          </p>

          <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search salons, stylists or services"
                className="h-11 bg-card pl-9"
                aria-label="Search salons"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={serviceType}
                onChange={(event) => {
                  setServiceType(event.target.value);
                  setPage(1);
                }}
                placeholder="Service type, for example Hair"
                className="h-11 bg-card sm:w-64"
                aria-label="Filter by service type"
              />
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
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
                      {entry.city}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="container py-8 sm:py-10">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">{hasFilters ? 'Matching salons' : 'Salons on DukaanHub'}</h2>
            <p className="text-sm text-muted-foreground">
              {query.isLoading ? 'Looking for salons…' : `${meta?.total ?? 0} salon${meta?.total === 1 ? '' : 's'} found`}
            </p>
          </div>
          {hasFilters ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
        </div>

        {query.isError ? <ErrorState message="The salon list could not be loaded." onRetry={() => void query.refetch()} /> : null}

        {query.isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <Card key={index} className="h-56 animate-pulse bg-muted/40" aria-hidden="true" />
            ))}
          </div>
        ) : null}

        {!query.isLoading && !query.isError && salons.length === 0 ? (
          <EmptyState
            icon={Scissors}
            title="No salons match these filters"
            description="Try another service type, city or search word. New salons appear after the platform team approves them."
            action={
              hasFilters ? (
                <Button variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : null}

        {salons.length > 0 ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {salons.map((salon) => (
              <Card key={salon.id} className="flex flex-col">
                <CardContent className="flex flex-1 flex-col gap-3 pt-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">{salon.profile?.doctorName ?? salon.name}</p>
                      <p className="text-xs text-muted-foreground">{salon.profile?.qualification ?? 'Stylist'}</p>
                    </div>
                    {salon.isVerified ? (
                      <BadgeCheck className="h-4 w-4 shrink-0 text-primary" aria-label="Verified salon" />
                    ) : null}
                  </div>
                  <Badge variant="secondary" className="w-fit">
                    {salon.profile?.specialty ?? 'Salon'}
                  </Badge>
                  <div className="space-y-1 text-sm">
                    <p className="flex items-center gap-1.5 font-medium">
                      <Scissors className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      {salon.name}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      {[salon.addressLine1, salon.city].filter(Boolean).join(', ') || 'Location not added'}
                    </p>
                  </div>
                  <Button asChild className="mt-auto w-full">
                    <Link to={`/salons/${salon.slug}`}>
                      <CalendarClock className="h-4 w-4" aria-hidden="true" />
                      View services &amp; slots
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : null}

        {meta && meta.totalPages > 1 ? (
          <div className="mt-8 flex items-center justify-between border-t pt-5">
            <p className="text-sm text-muted-foreground">
              Page {meta.page} of {meta.totalPages}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>
                Previous
              </Button>
              <Button variant="outline" size="sm" disabled={page >= meta.totalPages} onClick={() => setPage((current) => current + 1)}>
                Next
              </Button>
            </div>
          </div>
        ) : null}

        <div className="mt-10 rounded-xl border bg-card p-5 sm:flex sm:items-center sm:justify-between sm:gap-6">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Scissors className="h-4 w-4 text-primary" aria-hidden="true" />
              Do you run a salon?
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Open a salon profile, add your services and time slots, and let customers reserve them.
            </p>
          </div>
          <Button asChild variant="outline" className="mt-4 shrink-0 sm:mt-0">
            <Link to="/register-salon">Open a salon profile</Link>
          </Button>
        </div>
      </section>
    </>
  );
}
