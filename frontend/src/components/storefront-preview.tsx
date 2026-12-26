import { MapPin, Star } from 'lucide-react';
import { cn } from '@/lib/utils';
import { themeFontClass, themeStyle } from '@/lib/storefront';
import type { StorefrontTheme } from '@/types/api';

/**
 * Small live preview of the storefront theme. It uses the same tokens and
 * layout classes as the public storefront so the owner sees the real result.
 */
export function StorefrontPreview({
  theme,
  shopName,
  logoUrl,
  city,
}: {
  theme: StorefrontTheme;
  shopName: string;
  logoUrl?: string | null;
  city?: string | null;
}) {
  const heading = theme.hero.heading || shopName;
  const subheading = theme.hero.subheading || 'A neighbourhood shop on DukaanHub.';

  return (
    <div className={cn('overflow-hidden rounded-xl border bg-card', themeFontClass(theme))} style={themeStyle(theme)}>
      {theme.announcement ? (
        <p
          className="px-4 py-1.5 text-center text-[11px] font-medium"
          style={{ backgroundColor: 'var(--store-accent)', color: 'var(--store-accent-fg)' }}
        >
          {theme.announcement}
        </p>
      ) : null}

      <div
        className="relative flex items-center gap-3 px-5 py-5"
        style={{
          background:
            theme.hero.style === 'plain'
              ? 'var(--store-accent-soft)'
              : `linear-gradient(120deg, var(--store-accent), var(--store-accent-soft))`,
          color: theme.hero.style === 'plain' ? '#1e293b' : 'var(--store-accent-fg)',
        }}
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/20">
          {logoUrl ? <img src={logoUrl} alt="" className="h-full w-full object-cover" /> : <span className="text-sm font-semibold">{shopName.charAt(0)}</span>}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{heading}</p>
          <p className="mt-0.5 line-clamp-1 text-[11px] opacity-80">{subheading}</p>
          <p className="mt-1 flex items-center gap-1 text-[10px] opacity-80">
            <MapPin className="h-2.5 w-2.5" />
            {city ?? 'Your city'}
            <Star className="ml-1 h-2.5 w-2.5" />
            New shop
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5 border-b bg-muted/40 px-4 py-2">
        {['All', 'New', 'Offers'].map((label, index) => (
          <span
            key={label}
            className="rounded px-2 py-1 text-center text-[10px] font-medium"
            style={
              index === 0
                ? { backgroundColor: 'var(--store-accent)', color: 'var(--store-accent-fg)' }
                : { backgroundColor: 'white', color: '#475569' }
            }
          >
            {label}
          </span>
        ))}
      </div>

      <div className={cn('p-3', theme.layout === 'showcase' ? 'space-y-2' : 'grid grid-cols-2 gap-2')}>
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className={cn('rounded-lg border bg-card p-2', theme.layout === 'showcase' && 'flex items-center gap-2')}>
            <div
              className={cn('rounded bg-muted', theme.layout === 'showcase' ? 'h-10 w-10 shrink-0' : 'h-12 w-full')}
              aria-hidden="true"
            />
            <div className={cn(theme.layout === 'showcase' ? 'min-w-0 flex-1' : 'mt-1.5 space-y-1')}>
              <div className="h-2 w-3/4 rounded bg-muted" aria-hidden="true" />
              <div className="h-2 w-1/3 rounded" style={{ backgroundColor: 'var(--store-accent)' }} aria-hidden="true" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
