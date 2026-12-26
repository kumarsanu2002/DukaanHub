import { Link } from 'react-router-dom';
import { BadgeCheck, Bike, Clock, MapPin, Package, Star, Store } from 'lucide-react';
import { openStatus } from '@/lib/shop-hours';
import { Badge } from '@/components/ui/badge';
import { formatMoney } from '@/lib/utils';
import type { DiscoveryShop } from '@/types/api';

export function ShopCard({ shop }: { shop: DiscoveryShop }) {
  const status = openStatus(shop.openingHours);
  return (
    <Link
      to={`/shop/${shop.slug}`}
      className="group flex flex-col overflow-hidden rounded-xl border bg-card shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg"
    >
      <div className="relative h-32 shrink-0 overflow-hidden bg-muted">
        {shop.bannerUrl ? (
          <img
            src={shop.bannerUrl}
            alt=""
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            loading="lazy"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-primary/25 via-primary/10 to-accent/15" aria-hidden="true" />
        )}
        {shop.isFeatured ? (
          <Badge className="absolute left-3 top-3 border-transparent bg-background/90 text-foreground shadow-sm">
            Featured
          </Badge>
        ) : null}
        {shop.distanceKm !== null ? (
          <Badge variant="secondary" className="absolute right-3 top-3 border-transparent bg-background/90 shadow-sm">
            <MapPin className="h-3 w-3" aria-hidden="true" />
            {shop.distanceKm < 1 ? `${Math.round(shop.distanceKm * 1000)} m` : `${shop.distanceKm} km`}
          </Badge>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-card">
            {shop.logoUrl ? (
              <img src={shop.logoUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
            ) : (
              <Store className="h-4 w-4 text-primary" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-1.5 truncate text-sm font-semibold">
              <span className="truncate">{shop.name}</span>
              {shop.isVerified ? (
                <BadgeCheck className="h-4 w-4 shrink-0 text-primary" aria-label="Verified shop" />
              ) : null}
            </h3>
            <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              {[shop.addressLine1, shop.city].filter(Boolean).join(', ') || 'Location not added'}
            </p>
          </div>
        </div>

        <p className="mt-3 line-clamp-2 min-h-[2.5rem] text-[13px] leading-relaxed text-muted-foreground">
          {shop.description ?? 'A local shop on DukaanHub.'}
        </p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {shop.categories.slice(0, 3).map((category) => (
            <span
              key={category.id}
              className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
            >
              {category.name}
            </span>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-3 text-[11px] text-muted-foreground">
          {status ? (
            <span className={status.open ? 'flex items-center gap-1 font-medium text-success' : 'flex items-center gap-1 text-muted-foreground'}>
              <Clock className="h-3 w-3" aria-hidden="true" />
              {status.label}
            </span>
          ) : null}
          <span className="flex items-center gap-1">
            <Star className="h-3 w-3 fill-warning text-warning" aria-hidden="true" />
            {shop.ratingCount > 0 ? `${shop.ratingAvg.toFixed(1)} (${shop.ratingCount})` : 'New shop'}
          </span>
          <span className="flex items-center gap-1">
            <Package className="h-3 w-3" aria-hidden="true" />
            {shop.productCount} product{shop.productCount === 1 ? '' : 's'}
          </span>
          {shop.deliveryEnabled ? (
            <span className="flex items-center gap-1">
              <Bike className="h-3 w-3" aria-hidden="true" />
              {shop.deliveryFee > 0 ? `${formatMoney(shop.deliveryFee)} delivery` : 'Free delivery'}
            </span>
          ) : null}
          {!shop.deliveryEnabled && shop.pickupEnabled ? (
            <span className="flex items-center gap-1">
              <Store className="h-3 w-3" aria-hidden="true" />
              Pickup only
            </span>
          ) : null}
        </div>
      </div>
    </Link>
  );
}
