import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  BadgeCheck,
  Bike,
  Clock,
  Mail,
  MapPin,
  Navigation,
  Package,
  Phone,
  Search,
  Share2,
  Star,
  Store,
} from 'lucide-react';
import { toast } from 'sonner';
import { AddToCartButton } from '@/components/add-to-cart';
import { FavoriteButton } from '@/components/favorite-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { usePageMeta } from '@/lib/seo';
import { absoluteShareUrl, shareOrCopy } from '@/lib/share';
import { directionsUrl, openStatus } from '@/lib/shop-hours';
import { cn, formatMoney } from '@/lib/utils';
import { productGridClass, themeFontClass, themeStyle } from '@/lib/storefront';
import type { PublicStorefront, StorefrontProduct } from '@/types/api';

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;

type ShopReviews = {
  ratingAvg: number;
  ratingCount: number;
  items: Array<{
    id: string;
    rating: number;
    comment: string | null;
    ownerReply: string | null;
    createdAt: string;
    customerName: string;
  }>;
};

export function StorefrontPage() {
  const { slug = '' } = useParams();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const query = useQuery({
    queryKey: ['storefront', slug, search, category, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), perPage: '12' });
      if (search) params.set('q', search);
      if (category) params.set('category', category);
      return api.get<PublicStorefront>(`/marketplace/shops/${encodeURIComponent(slug)}?${params.toString()}`);
    },
    enabled: Boolean(slug),
  });

  const reviewsQuery = useQuery({
    queryKey: ['shop-reviews', slug],
    queryFn: () => api.get<ShopReviews>(`/reviews/shop/${encodeURIComponent(slug)}`),
    enabled: Boolean(slug) && query.isSuccess,
  });

  const loadedShop = query.data?.shop;
  usePageMeta(
    loadedShop
      ? {
          title: `${loadedShop.name}${loadedShop.city ? ` in ${loadedShop.city}` : ''} | DukaanHub`,
          description:
            loadedShop.description?.trim() ||
            `Browse products from ${loadedShop.name}${loadedShop.city ? ` in ${loadedShop.city}` : ''} and pay the shop directly by UPI on DukaanHub.`,
          path: `/store/${encodeURIComponent(loadedShop.slug)}`,
          image: loadedShop.bannerUrl ?? loadedShop.logoUrl,
        }
      : null,
  );

  if (query.isLoading) {
    return (
      <div className="container py-16" aria-hidden="true">
        <div className="h-56 animate-pulse rounded-xl border bg-muted/40" />
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-64 animate-pulse rounded-xl border bg-muted/40" />
          ))}
        </div>
      </div>
    );
  }

  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="container py-16">
        {notFound ? (
          <EmptyState
            icon={Store}
            title="This shop is not available"
            description="The shop does not exist or it is waiting for platform approval."
            action={
              <Button asChild variant="outline">
                <Link to="/marketplace">Browse the marketplace</Link>
              </Button>
            }
          />
        ) : (
          <ErrorState message="The storefront could not be loaded." onRetry={() => void query.refetch()} />
        )}
      </div>
    );
  }

  const data = query.data;
  if (!data) return null;

  const { shop, theme, categories, featuredProducts, products, pagination } = data;
  const today = DAYS[(new Date().getDay() + 6) % 7] ?? 'monday';
  const todayHours = shop.openingHours?.[today];
  const status = openStatus(shop.openingHours);
  const directions = directionsUrl({
    name: shop.name,
    address: [shop.addressLine1, shop.addressLine2, shop.city, shop.state, shop.postalCode],
    latitude: shop.latitude,
    longitude: shop.longitude,
  });

  return (
    <div className={cn('bg-background pb-16', themeFontClass(theme))} style={themeStyle(theme)}>
      {theme.announcement ? (
        <p
          className="px-4 py-2 text-center text-xs font-medium"
          style={{ backgroundColor: 'var(--store-accent)', color: 'var(--store-accent-fg)' }}
        >
          {theme.announcement}
        </p>
      ) : null}

      <section
        className="relative border-b"
        style={{
          background:
            theme.hero.style === 'plain'
              ? 'var(--store-accent-soft)'
              : theme.hero.style === 'image' && theme.hero.imageUrl
                ? `linear-gradient(0deg, rgba(15,23,42,0.65), rgba(15,23,42,0.35)), url(${theme.hero.imageUrl}) center/cover`
                : 'linear-gradient(120deg, var(--store-accent), var(--store-accent-soft))',
          color: theme.hero.style === 'plain' ? undefined : 'var(--store-accent-fg)',
        }}
      >
        <div className="container py-10 sm:py-14">
          <Link
            to="/marketplace"
            className="inline-flex items-center gap-1.5 text-xs font-medium opacity-80 transition-opacity hover:opacity-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to marketplace
          </Link>

          <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/25 bg-white/15">
                {shop.logoUrl ? (
                  <img src={shop.logoUrl} alt="" className="h-full w-full object-cover" decoding="async" />
                ) : (
                  <Store className="h-7 w-7 opacity-80" aria-hidden="true" />
                )}
              </span>
              <div>
                <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                  {theme.hero.heading || shop.name}
                  {shop.isVerified ? (
                    <BadgeCheck className="h-5 w-5" aria-label="Verified shop" />
                  ) : null}
                </h1>
                <p className="mt-1.5 max-w-xl text-sm leading-relaxed opacity-90">
                  {theme.hero.subheading || shop.description || 'A local shop on DukaanHub.'}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs opacity-90">
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    {[shop.addressLine1, shop.city].filter(Boolean).join(', ') || 'Location not added'}
                  </span>
                  <span className="flex items-center gap-1">
                    <Star className="h-3.5 w-3.5" aria-hidden="true" />
                    {shop.ratingCount > 0 ? `${shop.ratingAvg.toFixed(1)} (${shop.ratingCount} reviews)` : 'New shop'}
                  </span>
                  {status ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2 py-0.5 font-medium">
                      <span className={status.open ? 'h-2 w-2 rounded-full bg-emerald-400' : 'h-2 w-2 rounded-full bg-rose-400'} aria-hidden="true" />
                      {status.label}
                    </span>
                  ) : null}
                  {todayHours ? (
                    <span className="flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      Today {todayHours.open}–{todayHours.close}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2">
              <FavoriteButton shopId={shop.id} />
              {shop.pickupEnabled ? <Badge variant="secondary">Pickup</Badge> : null}
              {shop.deliveryEnabled ? (
                <Badge variant="secondary" className="gap-1">
                  <Bike className="h-3 w-3" aria-hidden="true" />
                  {shop.deliveryFee > 0 ? `${formatMoney(shop.deliveryFee)} delivery` : 'Free delivery'}
                </Badge>
              ) : null}
              {shop.minOrderAmount > 0 ? (
                <Badge variant="secondary">Min order {formatMoney(shop.minOrderAmount)}</Badge>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      <div className="container">
        {theme.showCategories && categories.length > 0 ? (
          <div className="flex gap-2 overflow-x-auto border-b py-4" aria-label="Product categories">
            <button
              type="button"
              onClick={() => {
                setCategory(null);
                setPage(1);
              }}
              className={cn(
                'shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
                category === null ? 'text-[var(--store-accent-fg)]' : 'bg-card text-muted-foreground hover:text-foreground',
              )}
              style={category === null ? { backgroundColor: 'var(--store-accent)', borderColor: 'var(--store-accent)' } : undefined}
            >
              All products
            </button>
            {categories.map((entry) => (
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
                    ? 'text-[var(--store-accent-fg)]'
                    : 'bg-card text-muted-foreground hover:text-foreground',
                )}
                style={
                  category === entry.slug
                    ? { backgroundColor: 'var(--store-accent)', borderColor: 'var(--store-accent)' }
                    : undefined
                }
              >
                {entry.name}
                <span className="ml-1.5 text-[11px] opacity-70">{entry.productCount}</span>
              </button>
            ))}
          </div>
        ) : null}

        {theme.showFeatured && featuredProducts.length > 0 && !search && !category && page === 1 ? (
          <section className="pt-8">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold tracking-tight">Featured at {shop.name}</h2>
              <Badge variant="outline" className="gap-1">
                <Star className="h-3 w-3" aria-hidden="true" />
                Owner picks
              </Badge>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {featuredProducts.slice(0, 3).map((product) => (
                <ProductCard key={product.id} product={product} shopSlug={shop.slug} featured />
              ))}
            </div>
          </section>
        ) : null}

        <section className="pt-8">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">
                {category ? categories.find((entry) => entry.slug === category)?.name ?? 'Products' : 'All products'}
              </h2>
              <p className="text-sm text-muted-foreground">
                {pagination.total} product{pagination.total === 1 ? '' : 's'}
              </p>
            </div>
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search this shop"
                className="pl-9"
                aria-label="Search products in this shop"
              />
            </div>
          </div>

          {products.length === 0 ? (
            <EmptyState
              icon={Package}
              title={search || category ? 'No products match this filter' : 'No products yet'}
              description={
                search || category
                  ? 'Try all products or another search word.'
                  : 'The shop has not added products yet. Check back soon.'
              }
              action={
                search || category ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearchInput('');
                      setCategory(null);
                    }}
                  >
                    Show all products
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className={productGridClass(theme)}>
              {products.map((product) => (
                <ProductCard key={product.id} product={product} shopSlug={shop.slug} />
              ))}
            </div>
          )}

          {pagination.totalPages > 1 ? (
            <div className="mt-8 flex items-center justify-between border-t pt-5">
              <p className="text-sm text-muted-foreground">
                Page {pagination.page} of {pagination.totalPages}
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
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </section>

        {theme.showAbout ? (
          <section className="mt-12 grid gap-5 border-t pt-8 lg:grid-cols-[1.2fr_0.8fr]">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">About {shop.name}</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                {shop.description || 'This shop has not added a description yet.'}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {shop.categories.map((entry) => (
                  <Badge key={entry.id} variant="outline">
                    {entry.name}
                  </Badge>
                ))}
              </div>
            </div>

            <div className="space-y-3 rounded-xl border bg-card p-5 text-sm">
              {shop.addressLine1 ? (
                <p className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--store-accent)]" aria-hidden="true" />
                  <span>
                    {shop.addressLine1}
                    {shop.addressLine2 ? <span className="block">{shop.addressLine2}</span> : null}
                    <span className="block text-muted-foreground">
                      {[shop.city, shop.state, shop.postalCode].filter(Boolean).join(', ')}
                    </span>
                  </span>
                </p>
              ) : null}
              {shop.phone ? (
                <p className="flex items-center gap-2.5">
                  <Phone className="h-4 w-4 shrink-0 text-[var(--store-accent)]" aria-hidden="true" />
                  <a href={`tel:${shop.phone}`} className="hover:underline">
                    {shop.phone}
                  </a>
                </p>
              ) : null}
              {shop.email ? (
                <p className="flex items-center gap-2.5">
                  <Mail className="h-4 w-4 shrink-0 text-[var(--store-accent)]" aria-hidden="true" />
                  <a href={`mailto:${shop.email}`} className="break-all hover:underline">
                    {shop.email}
                  </a>
                </p>
              ) : null}

              {shop.openingHours ? (
                <div className="border-t pt-3">
                  <p className="font-medium">Opening hours</p>
                  <dl className="mt-2 space-y-1 text-xs">
                    {DAYS.map((day) => {
                      const hours = shop.openingHours?.[day];
                      return (
                        <div key={day} className="flex justify-between gap-4 capitalize">
                          <dt className="text-muted-foreground">{day}</dt>
                          <dd className={day === today ? 'font-semibold' : ''}>
                            {hours ? `${hours.open} – ${hours.close}` : 'Closed'}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              ) : null}

              {shop.upiId ? (
                <p className="border-t pt-3 text-xs text-muted-foreground">
                  Pay this shop directly by UPI: <span className="font-medium text-foreground">{shop.upiId}</span>
                </p>
              ) : null}
              {shop.upiQrUrl ? (
                <div className="space-y-2 border-t pt-3">
                  <p className="text-xs text-muted-foreground">Scan to pay this shop by UPI</p>
                  <img
                    src={shop.upiQrUrl}
                    alt={`UPI QR code for ${shop.name}`}
                    className="h-40 w-40 rounded-lg border bg-white object-contain p-2"
                    loading="lazy"
                  />
                </div>
              ) : null}
              {directions ? (
                <a href={directions} target="_blank" rel="noreferrer" className="flex items-center gap-2 border-t pt-3 font-medium text-[var(--store-accent)] hover:underline">
                  <Navigation className="h-4 w-4" aria-hidden="true" /> Get directions
                </a>
              ) : null}
            </div>
          </section>
        ) : null}

        <section className="mt-10 border-t pt-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight">Customer reviews</h2>
            {reviewsQuery.data && reviewsQuery.data.ratingCount > 0 ? (
              <span className="flex items-center gap-1.5 text-sm">
                <Star className="h-4 w-4 fill-warning text-warning" aria-hidden="true" />
                {reviewsQuery.data.ratingAvg.toFixed(1)} from {reviewsQuery.data.ratingCount} review{reviewsQuery.data.ratingCount === 1 ? '' : 's'}
              </span>
            ) : null}
          </div>
          {reviewsQuery.isLoading ? (
            <div className="mt-4 h-24 animate-pulse rounded-xl border bg-muted/40" aria-hidden="true" />
          ) : (reviewsQuery.data?.items.length ?? 0) === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">No reviews yet. Buyers can review after a delivered and paid order.</p>
          ) : (
            <div className="mt-4 space-y-4">
              {reviewsQuery.data?.items.map((review) => (
                <article key={review.id} className="rounded-xl border bg-card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium">{review.customerName}</p>
                    <span className="flex items-center gap-0.5" aria-label={`${review.rating} out of 5 stars`}>
                      {Array.from({ length: 5 }).map((_, index) => (
                        <Star key={index} className={index < review.rating ? 'h-3.5 w-3.5 fill-warning text-warning' : 'h-3.5 w-3.5 text-muted-foreground/40'} aria-hidden="true" />
                      ))}
                    </span>
                  </div>
                  {review.comment ? <p className="mt-2 text-sm text-muted-foreground">{review.comment}</p> : null}
                  {review.ownerReply ? (
                    <div className="mt-3 rounded-lg bg-muted/60 p-3 text-sm">
                      <p className="text-xs font-semibold">Reply from {shop.name}</p>
                      <p className="mt-1 text-muted-foreground">{review.ownerReply}</p>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function ProductCard({
  product,
  shopSlug,
  featured = false,
}: {
  product: StorefrontProduct;
  shopSlug: string;
  featured?: boolean;
}) {
  const image = product.images[0]?.url;
  const soldOut = product.trackInventory && product.stockQuantity <= 0;
  const productPath = `/product/${encodeURIComponent(shopSlug)}/${encodeURIComponent(product.slug)}`;

  const shareProduct = async () => {
    const result = await shareOrCopy({
      title: product.name,
      text: `${product.name} on DukaanHub`,
      url: absoluteShareUrl(`/store/${encodeURIComponent(shopSlug)}/product/${encodeURIComponent(product.slug)}`),
    });
    if (result === 'copied') toast.success('Product link copied. Paste it to share.');
    if (result === 'failed') toast.error('The link could not be copied.');
  };

  return (
    <article className="group overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-md">
      <div className={cn('relative overflow-hidden bg-muted', featured ? 'h-48' : 'h-40')}>
        <Link to={productPath} className="block h-full w-full" aria-label={`View ${product.name}`}>
          {image ? (
            <img
              src={image}
              alt={product.images[0]?.alt ?? product.name}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground">
              <Package className="h-7 w-7" aria-hidden="true" />
            </div>
          )}
        </Link>
        {soldOut ? (
          <Badge variant="secondary" className="absolute right-2 top-2 bg-background/90">
            Out of stock
          </Badge>
        ) : product.compareAtPrice ? (
          <Badge
            className="absolute right-2 top-2 border-transparent text-[10px]"
            style={{ backgroundColor: 'var(--store-accent)', color: 'var(--store-accent-fg)' }}
          >
            Sale
          </Badge>
        ) : null}
      </div>
      <div className="space-y-1.5 p-3.5">
        {product.category ? (
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            {product.category.name}
          </p>
        ) : null}
        <div className="flex items-start justify-between gap-1">
          <h3 className="line-clamp-1 text-sm font-semibold">
            <Link to={productPath} className="hover:underline">
              {product.name}
            </Link>
          </h3>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="-mr-1 -mt-1 h-8 w-8 shrink-0"
            onClick={() => void shareProduct()}
            aria-label={`Share ${product.name}`}
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
        {product.description ? (
          <p className="line-clamp-2 min-h-[2.2rem] text-xs leading-relaxed text-muted-foreground">
            {product.description}
          </p>
        ) : null}
        <div className="flex items-baseline gap-2 pt-0.5">
          <span className="text-base font-semibold">{formatMoney(product.price)}</span>
          {product.compareAtPrice ? (
            <span className="text-xs text-muted-foreground line-through">{formatMoney(product.compareAtPrice)}</span>
          ) : null}
        </div>
        <div className="pt-1.5">
          <AddToCartButton productId={product.id} productName={product.name} disabled={soldOut} className="w-full" />
        </div>
        {product.variants.length > 0 ? (
          <p className="text-[11px] text-muted-foreground">
            {Array.from(new Set(product.variants.map((variant) => variant.value))).slice(0, 4).join(' · ')}
          </p>
        ) : null}
      </div>
    </article>
  );
}
