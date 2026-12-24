import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, CalendarClock, MapPin, Search, Stethoscope } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { api } from '@/lib/api';
import { usePageMeta } from '@/lib/seo';
import { formatMoney } from '@/lib/utils';
import type { MarketplaceCity, PublicClinic } from '@/types/api';

export function ClinicsPage() {
  usePageMeta({
    title: 'Clinics – Find a doctor | DukaanHub',
    description: 'Find local clinics on DukaanHub. See doctor details, open time slots and book an appointment.',
    path: '/clinics',
  });

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [specialty, setSpecialty] = useState('');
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
    queryKey: ['clinics', search, specialty, city, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), perPage: '12' });
      if (search) params.set('q', search);
      if (specialty.trim()) params.set('specialty', specialty.trim());
      if (city) params.set('city', city);
      return api.getPage<PublicClinic>(`/clinics?${params.toString()}`);
    },
  });

  const clinics = query.data?.items ?? [];
  const meta = query.data?.meta;
  const hasFilters = Boolean(search || specialty.trim() || city);

  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setSpecialty('');
    setCity('');
    setPage(1);
  };

  return (
    <>
      <section className="border-b bg-gradient-to-b from-primary/[0.07] to-background">
        <div className="container py-10 sm:py-14">
          <Badge variant="outline" className="gap-1.5 border-primary/25 bg-card">
            <Stethoscope className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Clinics &amp; appointments
          </Badge>
          <h1 className="mt-4 max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl">Book a doctor near you</h1>
          <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
            Find approved clinics, see the doctor and consultation fee, then reserve an open time slot.
          </p>

          <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search doctors, clinics or specialties"
                className="h-11 bg-card pl-9"
                aria-label="Search clinics"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={specialty}
                onChange={(event) => {
                  setSpecialty(event.target.value);
                  setPage(1);
                }}
                placeholder="Specialty, for example Cardiology"
                className="h-11 bg-card sm:w-64"
                aria-label="Filter by specialty"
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
            <h2 className="text-lg font-semibold tracking-tight">{hasFilters ? 'Matching clinics' : 'Clinics on DukaanHub'}</h2>
            <p className="text-sm text-muted-foreground">
              {query.isLoading ? 'Looking for clinics…' : `${meta?.total ?? 0} clinic${meta?.total === 1 ? '' : 's'} found`}
            </p>
          </div>
          {hasFilters ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
        </div>

        {query.isError ? <ErrorState message="The clinic list could not be loaded." onRetry={() => void query.refetch()} /> : null}

        {query.isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <Card key={index} className="h-56 animate-pulse bg-muted/40" aria-hidden="true" />
            ))}
          </div>
        ) : null}

        {!query.isLoading && !query.isError && clinics.length === 0 ? (
          <EmptyState
            icon={Stethoscope}
            title="No clinics match these filters"
            description="Try another specialty, city or search word. New clinics appear after the platform team approves them."
            action={
              hasFilters ? (
                <Button variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : null}

        {clinics.length > 0 ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {clinics.map((clinic) => (
              <Card key={clinic.id} className="flex flex-col">
                <CardContent className="flex flex-1 flex-col gap-3 pt-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">{clinic.profile?.doctorName ?? clinic.name}</p>
                      <p className="text-xs text-muted-foreground">{clinic.profile?.qualification ?? 'Doctor'}</p>
                    </div>
                    {clinic.isVerified ? (
                      <BadgeCheck className="h-4 w-4 shrink-0 text-primary" aria-label="Verified clinic" />
                    ) : null}
                  </div>
                  <Badge variant="secondary" className="w-fit">
                    {clinic.profile?.specialty ?? 'General'}
                  </Badge>
                  <div className="space-y-1 text-sm">
                    <p className="flex items-center gap-1.5 font-medium">
                      <Stethoscope className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      {clinic.name}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      {[clinic.addressLine1, clinic.city].filter(Boolean).join(', ') || 'Location not added'}
                    </p>
                  </div>
                  <p className="text-sm">
                    <span className="font-semibold">{formatMoney(clinic.profile?.consultationFee ?? 0)}</span>{' '}
                    <span className="text-xs text-muted-foreground">consultation</span>
                  </p>
                  <Button asChild className="mt-auto w-full">
                    <Link to={`/clinics/${clinic.slug}`}>
                      <CalendarClock className="h-4 w-4" aria-hidden="true" />
                      View slots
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
              <Stethoscope className="h-4 w-4 text-primary" aria-hidden="true" />
              Do you run a clinic?
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Open a clinic profile, add your time slots and let patients reserve them.
            </p>
          </div>
          <Button asChild variant="outline" className="mt-4 shrink-0 sm:mt-0">
            <Link to="/register-clinic">Open a clinic profile</Link>
          </Button>
        </div>
      </section>
    </>
  );
}
