import type { CSSProperties } from 'react';
import type { StorefrontTheme } from '@/types/api';

export const STOREFRONT_ACCENTS = {
  teal: { label: 'Teal', color: '#0f766e', soft: '#ccfbf1', foreground: '#ffffff' },
  indigo: { label: 'Indigo', color: '#4338ca', soft: '#e0e7ff', foreground: '#ffffff' },
  rose: { label: 'Rose', color: '#be123c', soft: '#ffe4e6', foreground: '#ffffff' },
  amber: { label: 'Amber', color: '#b45309', soft: '#fef3c7', foreground: '#ffffff' },
  emerald: { label: 'Emerald', color: '#047857', soft: '#d1fae5', foreground: '#ffffff' },
  slate: { label: 'Slate', color: '#334155', soft: '#e2e8f0', foreground: '#ffffff' },
} as const;

export const defaultStorefrontTheme: StorefrontTheme = {
  accent: 'teal',
  font: 'sans',
  layout: 'grid',
  hero: { heading: null, subheading: null, imageUrl: null, style: 'gradient' },
  announcement: null,
  showFeatured: true,
  showCategories: true,
  showAbout: true,
  productColumns: 3,
};

export function themeStyle(theme: StorefrontTheme): CSSProperties {
  const accent = STOREFRONT_ACCENTS[theme.accent] ?? STOREFRONT_ACCENTS.teal;
  return {
    '--store-accent': accent.color,
    '--store-accent-soft': accent.soft,
    '--store-accent-fg': accent.foreground,
  } as CSSProperties;
}

export function themeFontClass(theme: StorefrontTheme) {
  if (theme.font === 'serif') return 'font-serif';
  if (theme.font === 'rounded') return 'font-sans tracking-[0.01em]';
  return 'font-sans';
}

export function productGridClass(theme: StorefrontTheme) {
  if (theme.layout === 'showcase') return 'grid gap-5 sm:grid-cols-1 lg:grid-cols-2';
  if (theme.productColumns === 2) return 'grid gap-5 sm:grid-cols-2';
  if (theme.productColumns === 4) return 'grid gap-5 sm:grid-cols-2 lg:grid-cols-4';
  return 'grid gap-5 sm:grid-cols-2 lg:grid-cols-3';
}
