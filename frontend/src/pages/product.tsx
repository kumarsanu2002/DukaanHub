import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  BadgeCheck,
  Bike,
  Check,
  Copy,
  Package,
  Share2,
  Star,
  Store,
} from 'lucide-react';
import { toast } from 'sonner';
import { AddToCartButton } from '@/components/add-to-cart';
import { FavoriteButton } from '@/components/favorite-button';
import { SocialShareLinks } from '@/components/share-buttons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiError, api } from '@/lib/api';
import { usePageMeta } from '@/lib/seo';
import { absoluteShareUrl, copyText, shareOrCopy } from '@/lib/share';
import { themeFontClass, themeStyle } from '@/lib/storefront';
import { cn, formatMoney } from '@/lib/utils';
import type { PublicProductDetail } from '@/types/api';

export function ProductPage() {
  const { shopSlug = '', productSlug = '' } = useParams();
  const [imageIndex, setImageIndex] = useState(0);
  const [copied, setCopied] = useState(false);

  const query = useQuery({
    queryKey: ['product', shopSlug, productSlug],
    queryFn: () =>
      api.get<PublicProductDetail>(
        `/marketplace/shops/${encodeURIComponent(shopSlug)}/products/${encodeURIComponent(productSlug)}`,
      ),
    enabled: Boolean(shopSlug && productSlug),
  });

  useEffect(() => {
    setImageIndex(0);
  }, [shopSlug, productSlug]);

  const data = query.data;
  const loadedProduct = data?.product;
  const loadedShop = data?.shop;

  usePageMeta(
    loadedProduct && loadedShop
      ? {
          title: `${loadedProduct.name} at ${loadedShop.name}${loadedShop.city ? ` in ${loadedShop.city}` : ''} | DukaanHub`,
          description:
            loadedProduct.description?.trim() ||
            `${loadedProduct.name} at ${loadedShop.name}. Price ${formatMoney(loadedProduct.price)}. View the product and pay the shop directly by UPI on DukaanHub.`,
          path: `/store/${encodeURIComponent(loadedShop.slug)}/product/${encodeURIComponent(loadedProduct.slug)}`,
          image: loadedProduct.images[0]?.url ?? loadedShop.bannerUrl ?? loadedShop.logoUrl,
        }
      : null,
  );

  if (query.isLoading) {
    return (
      <div className="container py-10" aria-hidden="true">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="aspect-square animate-pulse rounded-xl border bg-muted/40" />
          <div className="space-y-4">
            <div className="h-8 w-2/3 animate-pulse rounded bg-muted/40" />
            <div className="h-6 w-1/3 animate-pulse rounded bg-muted/40" />
            <div className="h-24 animate-pulse rounded bg-muted/40" />
          </div>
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
            icon={Package}
            title="This product is not available"
            description="The product does not exist, or its shop is waiting for approval or has an inactive plan."
            action={
              <Button asChild variant="outline">
                <Link to="/marketplace">Browse the marketplace</Link>
              </Button>
            }
          />
        ) : (
          <ErrorState message="The product could not be loaded." onRetry={() => void query.refetch()} />
        )}
      </div>
    );
  }

  if (!data) return null;
  const { shop, product, theme } = data;

  const images = product.images;
  const activeImage = images[Math.min(imageIndex, Math.max(images.length - 1, 0))];
  const soldOut = product.trackInventory && product.stockQuantity <= 0;
  const lowStock = !soldOut && product.trackInventory && product.stockQuantity <= 5;
  const compareAt = product.compareAtPrice;
  const hasDiscount = compareAt !== null && compareAt > product.price;
  const discount = hasDiscount ? Math.round(((compareAt - product.price) / compareAt) * 100) : null;
  const variantValues = Array.from(new Set(product.variants.map((variant) => variant.value))).slice(0, 8);
  const previewUrl = absoluteShareUrl(
    `/store/${encodeURIComponent(shop.slug)}/product/${encodeURIComponent(product.slug)}`,
  );
  const shareText = `${product.name} at ${shop.name} on DukaanHub`;

  const copyLink = async () => {
    const ok = await copyText(previewUrl);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      return;
    }
    toast.error('The link could not be copied. Select the link and copy it.');
  };

  const share = async () => {
    const result = await shareOrCopy({ title: `${product.name} at ${shop.name}`, text: shareText, url: previewUrl });
    if (result === 'copied') toast.message('Link copied. Paste it in your app to share.');
    if (result === 'failed') toast.error('The link could not be copied. Select the link and copy it.');
  };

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

      <div className="container py-8">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <Link
            to={`/shop/${shop.slug}`}
            className="inline-flex items-center gap-1.5 font-medium text-foreground hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to {shop.name}
          </Link>
          <Link to="/marketplace" className="hover:underline">
            Marketplace
          </Link>
        </div>

        <div className="mt-6 grid gap-8 lg:grid-cols-2">
          <div>
            <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border bg-muted">
              {activeImage ? (
                <img
                  src={activeImage.url}
                  alt={activeImage.alt ?? product.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <Package className="h-12 w-12 text-muted-foreground" aria-hidden="true" />
              )}
            </div>
            {images.length > 1 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {images.map((image, index) => (
                  <button
                    key={image.id}
                    type="button"
                    onClick={() => setImageIndex(index)}
                    aria-label={`Show image ${index + 1} of ${images.length}`}
                    aria-pressed={index === imageIndex}
                    className={cn(
                      'h-16 w-16 overflow-hidden rounded-lg border-2 bg-muted',
                      index === imageIndex ? 'border-[var(--store-accent)]' : 'border-transparent',
                    )}
                  >
                    <img src={image.url} alt="" className="h-full w-full object-cover" loading="lazy" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              {product.category ? <Badge variant="outline">{product.category.name}</Badge> : null}
              {soldOut ? <Badge variant="secondary">Out of stock</Badge> : null}
              {discount ? (
                <Badge style={{ backgroundColor: 'var(--store-accent)', color: 'var(--store-accent-fg)' }}>
                  {discount}% off
                </Badge>
              ) : null}
            </div>

            <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">{product.name}</h1>

            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <Link
                to={`/shop/${shop.slug}`}
                className="inline-flex items-center gap-1.5 font-medium text-foreground hover:underline"
              >
                <Store className="h-4 w-4" aria-hidden="true" />
                {shop.name}
                {shop.isVerified ? <BadgeCheck className="h-4 w-4 text-primary" aria-label="Verified shop" /> : null}
              </Link>
              {shop.city ? <span>{shop.city}</span> : null}
            </p>

            <div className="mt-4 flex flex-wrap items-baseline gap-2">
              <span className="text-2xl font-semibold">{formatMoney(product.price)}</span>
              {hasDiscount ? (
                <span className="text-sm text-muted-foreground line-through">{formatMoney(compareAt)}</span>
              ) : null}
            </div>
            {lowStock ? <p className="mt-1 text-xs font-medium text-warning">Only {product.stockQuantity} left</p> : null}

            {product.description ? (
              <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-foreground/90">
                {product.description}
              </p>
            ) : null}

            {variantValues.length > 0 ? (
              <p className="mt-4 text-xs text-muted-foreground">Options: {variantValues.join(' · ')}</p>
            ) : null}

            <div className="mt-6 flex flex-wrap items-center gap-2">
              <AddToCartButton
                productId={product.id}
                productName={product.name}
                disabled={soldOut}
                className="w-full sm:w-auto"
              />
              <FavoriteButton shopId={shop.id} />
            </div>

            <div className="mt-6 space-y-3 rounded-xl border bg-card p-4">
              <p className="text-sm font-medium">Share this product</p>
              <p className="break-all rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">{previewUrl}</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => void copyLink()}>
                  {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                  {copied ? 'Link copied' : 'Copy link'}
                </Button>
                <Button size="sm" onClick={() => void share()}>
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  Share
                </Button>
              </div>
              <SocialShareLinks url={previewUrl} text={shareText} />
              <p className="text-[11px] text-muted-foreground">
                The link shows this product and the shop. It works while the shop is approved and its plan is active.
              </p>
            </div>

            <div className="mt-4 rounded-xl border bg-card p-4 text-sm">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-card">
                  {shop.logoUrl ? (
                    <img src={shop.logoUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Store className="h-4 w-4 text-primary" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-medium">
                    {shop.name}
                    {shop.isVerified ? <BadgeCheck className="h-4 w-4 text-primary" aria-label="Verified shop" /> : null}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {[shop.city, shop.state].filter(Boolean).join(', ') || 'Location not added'}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Star className="h-3 w-3 fill-warning text-warning" aria-hidden="true" />
                      {shop.ratingCount > 0 ? `${shop.ratingAvg.toFixed(1)} (${shop.ratingCount} reviews)` : 'New shop'}
                    </span>
                    {shop.deliveryEnabled ? (
                      <span className="flex items-center gap-1">
                        <Bike className="h-3 w-3" aria-hidden="true" />
                        {shop.deliveryFee > 0 ? `${formatMoney(shop.deliveryFee)} delivery` : 'Free delivery'}
                      </span>
                    ) : null}
                    {shop.pickupEnabled ? <span>Pickup available</span> : null}
                  </div>
                </div>
              </div>
              <Button asChild size="sm" variant="outline" className="mt-3">
                <Link to={`/shop/${shop.slug}`}>Visit {shop.name}</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
