import { useEffect } from 'react';

export type PageMeta = {
  title: string;
  description?: string | null;
  /** Canonical path on this site, for example /store/my-shop. */
  path: string;
  /** Image URL or site-relative path. Defaults to the DukaanHub icon. */
  image?: string | null;
};

type MetaEntry = { attr: 'name' | 'property'; key: string };

function cleanText(value: string, max: number) {
  const text = value.replace(/\s+/g, ' ').trim();
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

function absoluteUrl(value: string, origin: string) {
  if (/^https?:\/\//i.test(value)) return value;
  return `${origin}${value.startsWith('/') ? '' : '/'}${value}`;
}

function selectorFor(entry: MetaEntry) {
  return `meta[${entry.attr}="${entry.key}"]`;
}

/**
 * Sets the title, description, canonical link and social share tags for the
 * current page, and restores the previous values when the page unmounts.
 */
export function usePageMeta(meta: PageMeta | null) {
  const title = meta?.title;
  const description = meta?.description;
  const path = meta?.path;
  const image = meta?.image;

  useEffect(() => {
    if (!title || !path) return;
    const origin = window.location.origin;
    const descriptionText = cleanText(
      description?.trim() ||
        'DukaanHub helps local shops sell online with their own storefront, direct UPI payments and zero commission.',
      160,
    );
    const canonical = absoluteUrl(path, origin);
    const imageUrl = absoluteUrl(image?.trim() || '/icons/icon-512.png', origin);

    const values: Array<MetaEntry & { value: string }> = [
      { attr: 'name', key: 'description', value: descriptionText },
      { attr: 'property', key: 'og:site_name', value: 'DukaanHub' },
      { attr: 'property', key: 'og:title', value: title },
      { attr: 'property', key: 'og:description', value: descriptionText },
      { attr: 'property', key: 'og:url', value: canonical },
      { attr: 'property', key: 'og:image', value: imageUrl },
      { attr: 'property', key: 'og:locale', value: 'en_IN' },
      { attr: 'name', key: 'twitter:card', value: 'summary_large_image' },
      { attr: 'name', key: 'twitter:title', value: title },
      { attr: 'name', key: 'twitter:description', value: descriptionText },
      { attr: 'name', key: 'twitter:image', value: imageUrl },
    ];

    const previousMeta = values.map((entry) => {
      const element = document.head.querySelector<HTMLMetaElement>(selectorFor(entry));
      return { entry, existed: Boolean(element), content: element?.getAttribute('content') ?? null };
    });
    const existingCanonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const previousCanonical = existingCanonical ? existingCanonical.getAttribute('href') : null;
    const previousTitle = document.title;

    document.title = title;
    for (const { attr, key, value } of values) {
      let element = document.head.querySelector<HTMLMetaElement>(selectorFor({ attr, key }));
      if (!element) {
        element = document.createElement('meta');
        element.setAttribute(attr, key);
        document.head.appendChild(element);
      }
      element.setAttribute('content', value);
    }

    const canonicalLink = existingCanonical ?? document.createElement('link');
    if (!existingCanonical) {
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', canonical);

    return () => {
      document.title = previousTitle;
      for (const { entry, existed, content } of previousMeta) {
        const element = document.head.querySelector<HTMLMetaElement>(selectorFor(entry));
        if (!element) continue;
        if (!existed) element.remove();
        else if (content !== null) element.setAttribute('content', content);
      }
      if (previousCanonical !== null) canonicalLink.setAttribute('href', previousCanonical);
      else canonicalLink.remove();
    };
  }, [title, description, path, image]);
}
