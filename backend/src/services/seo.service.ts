import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { publicShopVisibility, publicShopWhere } from '../lib/shopVisibility';

const DAY_NAMES: Array<{ key: string; schema: string }> = [
  { key: 'monday', schema: 'Monday' },
  { key: 'tuesday', schema: 'Tuesday' },
  { key: 'wednesday', schema: 'Wednesday' },
  { key: 'thursday', schema: 'Thursday' },
  { key: 'friday', schema: 'Friday' },
  { key: 'saturday', schema: 'Saturday' },
  { key: 'sunday', schema: 'Sunday' },
];

function webBase() {
  return env.PUBLIC_WEB_URL.replace(/\/+$/, '');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function absoluteUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  const base = webBase();
  return `${base}${value.startsWith('/') ? '' : '/'}${value}`;
}

/** In-page image URL. Local development URLs become site-relative so they load on any host. */
function inlineImageUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value, 'http://placeholder.invalid');
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return `${parsed.pathname}${parsed.search}`;
    }
  } catch {
    // Keep the raw value when it is not a URL.
  }
  return value;
}

function truncate(value: string, max: number): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

function formatRupees(value: number): string {
  return `₹${value.toFixed(2)}`;
}

type OpeningHours = Record<string, { open?: string; close?: string } | null> | null;

function openingHoursSpecification(hours: OpeningHours) {
  if (!hours) return [];
  const list: Array<Record<string, string>> = [];
  for (const day of DAY_NAMES) {
    const entry = hours[day.key];
    if (!entry?.open || !entry?.close) continue;
    list.push({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: `https://schema.org/${day.schema}`,
      opens: entry.open,
      closes: entry.close,
    });
  }
  return list;
}

const storefrontSelect = {
  kind: true,
  name: true,
  slug: true,
  description: true,
  logoUrl: true,
  bannerUrl: true,
  phone: true,
  email: true,
  addressLine1: true,
  addressLine2: true,
  city: true,
  state: true,
  postalCode: true,
  latitude: true,
  longitude: true,
  isVerified: true,
  pickupEnabled: true,
  deliveryEnabled: true,
  deliveryFee: true,
  openingHours: true,
  ratingAvg: true,
  ratingCount: true,
  categories: { select: { category: { select: { name: true } } } },
  clinicProfile: { select: { doctorName: true, specialty: true, qualification: true, bio: true } },
  products: {
    where: { isActive: true, deletedAt: null },
    orderBy: [{ isFeatured: 'desc' as const }, { createdAt: 'desc' as const }],
    take: 60,
    select: {
      name: true,
      description: true,
      price: true,
      stockQuantity: true,
      trackInventory: true,
      images: { select: { url: true, alt: true }, orderBy: { sortOrder: 'asc' as const }, take: 1 },
    },
  },
};

function notFoundPageHtml(heading: string, message: string): string {
  return `<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>${escapeHtml(heading)} | DukaanHub</title>
<style>body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#f8fafc;color:#0f172a;display:grid;min-height:100vh;place-items:center}main{max-width:32rem;padding:2rem;text-align:center}a{color:#0f766e;font-weight:600}</style>
</head>
<body>
<main>
<h1>${escapeHtml(heading)}</h1>
<p>${escapeHtml(message)}</p>
<p><a href="/marketplace">Browse shops on DukaanHub</a></p>
</main>
</body>
</html>`;
}

export const notFoundStorefrontHtml = notFoundPageHtml(
  'Shop not found',
  'This shop does not exist or it is waiting for platform approval.',
);

export const notFoundProductHtml = notFoundPageHtml(
  'Product not found',
  'This product does not exist or its shop is not available.',
);

const pageStyle = `
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#0f172a;background:#f8fafc;line-height:1.55}
a{color:#0f766e}
.site-header{background:#0f172a;color:#fff;padding:.85rem 1.25rem}
.site-header a{color:#fff;text-decoration:none;font-weight:700;letter-spacing:-.01em}
.wrap{max-width:64rem;margin:0 auto;padding:1.75rem 1.25rem 3rem}
.eyebrow{margin:0;text-transform:uppercase;letter-spacing:.08em;font-size:.75rem;font-weight:700;color:#0f766e}
h1{margin:.35rem 0 .5rem;font-size:2rem;line-height:1.15;letter-spacing:-.02em}
.lead{margin:0 0 1rem;font-size:1.05rem;color:#475569;max-width:46rem}
.meta{display:flex;flex-wrap:wrap;gap:.5rem .9rem;font-size:.85rem;color:#475569;margin-bottom:1.25rem}
.pill{background:#e2e8f0;color:#0f172a;border-radius:999px;padding:.2rem .7rem;font-size:.78rem;font-weight:600}
.cta{display:inline-block;background:#0f766e;color:#fff;text-decoration:none;font-weight:700;padding:.7rem 1.1rem;border-radius:.6rem;margin:.25rem 0 1.5rem}
.actions{display:flex;flex-wrap:wrap;gap:.6rem;margin:0 0 1.5rem}
.actions .cta{margin:0}
.cta.secondary{background:#fff;color:#0f766e;border:1px solid #0f766e}
.price-row{display:flex;flex-wrap:wrap;align-items:baseline;gap:.65rem;margin:.35rem 0 1rem}
.price-now{font-size:1.6rem;font-weight:800}
.price-was{color:#64748b;text-decoration:line-through}
.hero{background:#fff;border:1px solid #e2e8f0;border-radius:1rem;padding:1rem;margin:1rem 0 1.5rem}
.hero img{display:block;width:100%;max-height:20rem;object-fit:cover;border-radius:.7rem}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:1rem;padding:1.25rem;margin-bottom:1.25rem}
h2{margin:0 0 .85rem;font-size:1.25rem;letter-spacing:-.01em}
.info{display:grid;gap:.65rem;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));margin:0}
.info dt{font-size:.72rem;text-transform:uppercase;letter-spacing:.06em;color:#64748b;font-weight:700}
.info dd{margin:.1rem 0 0}
.hours{width:100%;border-collapse:collapse;font-size:.9rem;margin-top:.75rem}
.hours th,.hours td{text-align:left;padding:.35rem 0;border-top:1px solid #f1f5f9;text-transform:capitalize}
.hours th{font-weight:600;width:45%}
.products{display:grid;gap:1rem;grid-template-columns:repeat(auto-fill,minmax(14rem,1fr));list-style:none;padding:0;margin:0}
.product{background:#fff;border:1px solid #e2e8f0;border-radius:.9rem;padding:.85rem;display:flex;flex-direction:column;gap:.4rem}
.product img{width:100%;height:9.5rem;object-fit:cover;border-radius:.6rem}
.product h3{margin:0;font-size:1rem}
.product p{margin:0;font-size:.85rem;color:#475569}
.price{font-weight:700;color:#0f172a;font-size:1rem}
.note{font-size:.8rem;color:#64748b}
footer{border-top:1px solid #e2e8f0;padding:1.25rem;text-align:center;font-size:.85rem;color:#64748b}
`;

type StorefrontRecord = Awaited<ReturnType<typeof findStorefront>>;

function findStorefront(slug: string) {
  return prisma.shop.findFirst({
    where: publicShopWhere({ slug }),
    select: storefrontSelect,
  });
}

function buildStorefrontHtml(shop: NonNullable<StorefrontRecord>): string {
  const base = webBase();
  const canonical = `${base}/store/${encodeURIComponent(shop.slug)}`;
  const isClinic = shop.kind === 'CLINIC';
  const isSalon = shop.kind === 'SALON';
  const isBooking = isClinic || isSalon;
  const clinic = shop.clinicProfile;
  const cityPart = shop.city ? ` in ${shop.city}` : '';
  const title = `${shop.name}${cityPart} | DukaanHub`;
  const fallbackDescription = isClinic
    ? `${shop.name}${cityPart}${clinic?.doctorName ? ` · ${clinic.doctorName}` : ''}. View clinic details and book an appointment on DukaanHub.`
    : isSalon
      ? `${shop.name}${cityPart}${clinic?.doctorName ? ` · ${clinic.doctorName}` : ''}. View salon services, prices and book an appointment on DukaanHub.`
      : `${shop.name}${cityPart}. Browse products and pay the shop directly by UPI on DukaanHub.`;
  const sourceDescription = shop.description?.trim() || clinic?.bio?.trim() || fallbackDescription;
  const description = truncate(sourceDescription, 160);
  const shopHours: OpeningHours =
    shop.openingHours && typeof shop.openingHours === 'object' ? (shop.openingHours as OpeningHours) : null;
  const hoursSpec = openingHoursSpecification(shopHours);
  const products = isBooking ? [] : shop.products;

  const logo = absoluteUrl(shop.logoUrl);
  const firstProductImage = absoluteUrl(products.find((product) => product.images[0]?.url)?.images[0]?.url);
  const heroImage = absoluteUrl(shop.bannerUrl) ?? logo ?? firstProductImage ?? `${base}/icons/icon-512.png`;
  // In-page images stay site-relative so they load on any host; share tags use the absolute URL.
  const inlineHero = inlineImageUrl(shop.bannerUrl || shop.logoUrl);
  const categoryNames = shop.categories.map((entry) => entry.category.name);
  const fullAddress = [shop.addressLine1, shop.addressLine2, shop.city, shop.state, shop.postalCode]
    .filter(Boolean)
    .join(', ');

  const productsLd = products.map((product) => ({
    '@type': 'Offer',
    priceCurrency: 'INR',
    price: Number(product.price).toFixed(2),
    availability:
      product.trackInventory && product.stockQuantity <= 0
        ? 'https://schema.org/OutOfStock'
        : 'https://schema.org/InStock',
    itemOffered: {
      '@type': 'Product',
      name: product.name,
      ...(product.description ? { description: truncate(product.description, 200) } : {}),
      ...(product.images[0]?.url ? { image: absoluteUrl(product.images[0].url) } : {}),
    },
  }));

  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': isClinic ? 'MedicalClinic' : isSalon ? 'HairSalon' : 'Store',
    '@id': canonical,
    name: shop.name,
    url: canonical,
    description,
    image: [heroImage],
    ...(logo ? { logo } : {}),
    ...(shop.phone ? { telephone: shop.phone } : {}),
    ...(shop.email ? { email: shop.email } : {}),
    ...(fullAddress
      ? {
          address: {
            '@type': 'PostalAddress',
            ...(shop.addressLine1 ? { streetAddress: [shop.addressLine1, shop.addressLine2].filter(Boolean).join(', ') } : {}),
            ...(shop.city ? { addressLocality: shop.city } : {}),
            ...(shop.state ? { addressRegion: shop.state } : {}),
            ...(shop.postalCode ? { postalCode: shop.postalCode } : {}),
            addressCountry: 'IN',
          },
        }
      : {}),
    ...(shop.latitude !== null && shop.longitude !== null
      ? {
          geo: {
            '@type': 'GeoCoordinates',
            latitude: Number(shop.latitude),
            longitude: Number(shop.longitude),
          },
        }
      : {}),
    ...(hoursSpec.length > 0 ? { openingHoursSpecification: hoursSpec } : {}),
    ...(categoryNames.length > 0 ? { knowsAbout: categoryNames } : {}),
    ...(isClinic && clinic?.specialty ? { medicalSpecialty: clinic.specialty } : {}),
    ...(clinic?.doctorName
      ? isClinic
        ? { employee: { '@type': 'Physician', name: clinic.doctorName, ...(clinic.qualification ? { hasCredential: clinic.qualification } : {}) } }
        : isSalon
          ? { employee: { '@type': 'Person', name: clinic.doctorName, ...(clinic.specialty ? { jobTitle: clinic.specialty } : {}) } }
          : {}
      : {}),
    ...(shop.ratingCount > 0 && Number(shop.ratingAvg) > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(shop.ratingAvg).toFixed(1),
            reviewCount: shop.ratingCount,
          },
        }
      : {}),
    ...(productsLd.length > 0 ? { makesOffer: productsLd } : {}),
  };

  const jsonLdText = JSON.stringify(jsonLd).replace(/</g, '\\u003c');

  const hoursRows = DAY_NAMES.map((day) => {
    const entry = shopHours?.[day.key] ?? null;
    return `<tr><th scope="row">${escapeHtml(day.schema)}</th><td>${
      entry?.open && entry?.close ? `${escapeHtml(entry.open)} – ${escapeHtml(entry.close)}` : 'Closed'
    }</td></tr>`;
  }).join('');

  const productCards = products
    .map((product) => {
      const image = product.images[0];
      const inlineSrc = inlineImageUrl(image?.url);
      const img = inlineSrc
        ? `<img src="${escapeHtml(inlineSrc)}" alt="${escapeHtml(image?.alt || product.name)}" loading="lazy" />`
        : '';
      const outOfStock = product.trackInventory && product.stockQuantity <= 0;
      return `<li class="product">${img}<h3>${escapeHtml(product.name)}</h3>${
        product.description ? `<p>${escapeHtml(truncate(product.description, 140))}</p>` : ''
      }<p class="price">${escapeHtml(formatRupees(Number(product.price)))}</p>${
        outOfStock ? '<p class="note">Out of stock</p>' : ''
      }</li>`;
    })
    .join('\n');

  const actionHref = isClinic
    ? `/clinics/${encodeURIComponent(shop.slug)}`
    : isSalon
      ? `/salons/${encodeURIComponent(shop.slug)}`
      : `/shop/${encodeURIComponent(shop.slug)}`;
  const actionLabel = isClinic
    ? `Book an appointment at ${shop.name}`
    : isSalon
      ? `Book a salon appointment at ${shop.name}`
      : `Open the ${shop.name} shop`;
  const showProducts = products.length > 0;

  return `<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}" />
<link rel="canonical" href="${escapeHtml(canonical)}" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="DukaanHub" />
<meta property="og:title" content="${escapeHtml(title)}" />
<meta property="og:description" content="${escapeHtml(description)}" />
<meta property="og:url" content="${escapeHtml(canonical)}" />
<meta property="og:image" content="${escapeHtml(heroImage)}" />
<meta property="og:image:alt" content="${escapeHtml(shop.name)}" />
<meta property="og:locale" content="en_IN" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${escapeHtml(title)}" />
<meta name="twitter:description" content="${escapeHtml(description)}" />
<meta name="twitter:image" content="${escapeHtml(heroImage)}" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<script type="application/ld+json">${jsonLdText}</script>
<style>${pageStyle}</style>
</head>
<body>
<header class="site-header"><a href="/">DukaanHub</a></header>
<main class="wrap">
<p class="eyebrow">${isClinic ? 'Clinic' : isSalon ? 'Salon' : 'Storefront'}</p>
<h1>${escapeHtml(shop.name)}</h1>
<p class="lead">${escapeHtml(description)}</p>
<div class="meta">
${shop.addressLine1 || shop.city ? `<span>${escapeHtml([shop.addressLine1, shop.city].filter(Boolean).join(', '))}</span>` : ''}
${shop.isVerified ? `<span class="pill">Verified ${isClinic ? 'clinic' : isSalon ? 'salon' : 'shop'}</span>` : ''}
${shop.ratingCount > 0 ? `<span>Rated ${Number(shop.ratingAvg).toFixed(1)} from ${shop.ratingCount} reviews</span>` : ''}
${shop.deliveryEnabled ? '<span class="pill">Delivery</span>' : ''}
${shop.pickupEnabled ? '<span class="pill">Pickup</span>' : ''}
</div>
<a class="cta" href="${escapeHtml(actionHref)}">${escapeHtml(actionLabel)}</a>
${inlineHero ? `<div class="hero"><img src="${escapeHtml(inlineHero)}" alt="${escapeHtml(shop.name)}" /></div>` : ''}
<section class="card" aria-labelledby="about-heading">
<h2 id="about-heading">About ${escapeHtml(shop.name)}</h2>
${sourceDescription !== description ? `<p>${escapeHtml(sourceDescription)}</p>` : ''}
<dl class="info">
${fullAddress ? `<div><dt>Address</dt><dd>${escapeHtml(fullAddress)}</dd></div>` : ''}
${shop.phone ? `<div><dt>Phone</dt><dd><a href="tel:${escapeHtml(shop.phone)}">${escapeHtml(shop.phone)}</a></dd></div>` : ''}
${shop.email ? `<div><dt>Email</dt><dd><a href="mailto:${escapeHtml(shop.email)}">${escapeHtml(shop.email)}</a></dd></div>` : ''}
${categoryNames.length > 0 ? `<div><dt>Categories</dt><dd>${escapeHtml(categoryNames.join(', '))}</dd></div>` : ''}
${clinic?.doctorName ? `<div><dt>${isSalon ? 'Stylist' : 'Doctor'}</dt><dd>${escapeHtml(clinic.doctorName)}${clinic.qualification ? ` · ${escapeHtml(clinic.qualification)}` : ''}${clinic.specialty ? ` · ${escapeHtml(clinic.specialty)}` : ''}</dd></div>` : ''}
${shop.deliveryEnabled ? `<div><dt>Delivery</dt><dd>${Number(shop.deliveryFee) > 0 ? `${escapeHtml(formatRupees(Number(shop.deliveryFee)))} delivery fee` : 'Free delivery'}</dd></div>` : ''}
</dl>
${hoursRows ? `<table class="hours"><caption class="note" style="text-align:left;padding-top:.75rem">Opening hours</caption><tbody>${hoursRows}</tbody></table>` : ''}
</section>
${
  showProducts
    ? `<section class="card" aria-labelledby="products-heading">
<h2 id="products-heading">Products at ${escapeHtml(shop.name)}</h2>
<ul class="products">
${productCards}
</ul>
<p class="note">Prices in Indian Rupees (INR). Pay ${escapeHtml(shop.name)} directly by UPI.</p>
</section>`
    : ''
}
<p class="note">${escapeHtml(shop.name)} is listed on DukaanHub. <a href="/marketplace">Browse shops</a>${isClinic ? ' · <a href="/clinics">Browse clinics</a>' : isSalon ? ' · <a href="/salons">Browse salons</a>' : ''}</p>
</main>
<footer>DukaanHub · Your shop, online · <a href="/">Home</a> · <a href="/marketplace">Marketplace</a> · <a href="/clinics">Clinics</a> · <a href="/salons">Salons</a></footer>
</body>
</html>`;
}

const productPreviewSelect = {
  name: true,
  slug: true,
  description: true,
  price: true,
  compareAtPrice: true,
  stockQuantity: true,
  trackInventory: true,
  category: { select: { name: true } },
  images: { select: { url: true, alt: true }, orderBy: { sortOrder: 'asc' as const } },
  shop: {
    select: {
      name: true,
      slug: true,
      logoUrl: true,
      bannerUrl: true,
      city: true,
      state: true,
      isVerified: true,
      pickupEnabled: true,
      deliveryEnabled: true,
      deliveryFee: true,
    },
  },
};

type ProductPreviewRecord = Awaited<ReturnType<typeof findProduct>>;

function findProduct(shopSlug: string, productSlug: string) {
  return prisma.product.findFirst({
    where: {
      slug: productSlug,
      isActive: true,
      deletedAt: null,
      shop: publicShopWhere({ slug: shopSlug }),
    },
    select: productPreviewSelect,
  });
}

function buildProductHtml(product: NonNullable<ProductPreviewRecord>): string {
  const base = webBase();
  const { shop } = product;
  const canonical = `${base}/store/${encodeURIComponent(shop.slug)}/product/${encodeURIComponent(product.slug)}`;
  const shopUrl = `${base}/store/${encodeURIComponent(shop.slug)}`;
  const cityPart = shop.city ? ` in ${shop.city}` : '';
  const title = `${product.name} at ${shop.name}${cityPart} | DukaanHub`;
  const price = Number(product.price);
  const compareAt = product.compareAtPrice !== null ? Number(product.compareAtPrice) : null;
  const outOfStock = product.trackInventory && product.stockQuantity <= 0;
  const fallbackDescription = `${product.name} at ${shop.name}${cityPart}. Price ${formatRupees(price)}. View the product and pay the shop directly by UPI on DukaanHub.`;
  const sourceDescription = product.description?.trim() || fallbackDescription;
  const description = truncate(sourceDescription, 160);

  const firstImage = product.images[0] ?? null;
  const shareImage =
    absoluteUrl(firstImage?.url) ??
    absoluteUrl(shop.bannerUrl) ??
    absoluteUrl(shop.logoUrl) ??
    `${base}/icons/icon-512.png`;
  const inlineImage = inlineImageUrl(firstImage?.url) ?? inlineImageUrl(shop.bannerUrl || shop.logoUrl);
  const imagesLd = product.images
    .map((image) => absoluteUrl(image.url))
    .filter((url): url is string => Boolean(url));

  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': canonical,
    name: product.name,
    description,
    url: canonical,
    ...(imagesLd.length > 0 ? { image: imagesLd } : {}),
    ...(product.category?.name ? { category: product.category.name } : {}),
    brand: { '@type': 'Brand', name: shop.name },
    offers: {
      '@type': 'Offer',
      url: canonical,
      priceCurrency: 'INR',
      price: price.toFixed(2),
      availability: outOfStock ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
      seller: { '@type': 'Store', name: shop.name, url: shopUrl },
    },
  };
  const jsonLdText = JSON.stringify(jsonLd).replace(/</g, '\\u003c');

  const actionHref = `/product/${encodeURIComponent(shop.slug)}/${encodeURIComponent(product.slug)}`;
  const shopHref = `/shop/${encodeURIComponent(shop.slug)}`;
  const shopAddress = [shop.city, shop.state].filter(Boolean).join(', ');
  const priceHtml = `<div class="price-row"><span class="price-now">${escapeHtml(formatRupees(price))}</span>${
    compareAt !== null && compareAt > price ? `<span class="price-was">${escapeHtml(formatRupees(compareAt))}</span>` : ''
  }${outOfStock ? '<span class="pill">Out of stock</span>' : ''}</div>`;

  return `<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}" />
<link rel="canonical" href="${escapeHtml(canonical)}" />
<meta property="og:type" content="product" />
<meta property="og:site_name" content="DukaanHub" />
<meta property="og:title" content="${escapeHtml(title)}" />
<meta property="og:description" content="${escapeHtml(description)}" />
<meta property="og:url" content="${escapeHtml(canonical)}" />
<meta property="og:image" content="${escapeHtml(shareImage)}" />
<meta property="og:image:alt" content="${escapeHtml(product.name)}" />
<meta property="og:locale" content="en_IN" />
<meta property="product:price:amount" content="${escapeHtml(price.toFixed(2))}" />
<meta property="product:price:currency" content="INR" />
<meta property="product:availability" content="${outOfStock ? 'out of stock' : 'in stock'}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${escapeHtml(title)}" />
<meta name="twitter:description" content="${escapeHtml(description)}" />
<meta name="twitter:image" content="${escapeHtml(shareImage)}" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<script type="application/ld+json">${jsonLdText}</script>
<style>${pageStyle}</style>
</head>
<body>
<header class="site-header"><a href="/">DukaanHub</a></header>
<main class="wrap">
<p class="eyebrow">${product.category?.name ? `${escapeHtml(product.category.name)} · ` : ''}${escapeHtml(shop.name)}</p>
<h1>${escapeHtml(product.name)}</h1>
${priceHtml}
<div class="actions">
<a class="cta" href="${escapeHtml(actionHref)}">View ${escapeHtml(product.name)}</a>
<a class="cta secondary" href="${escapeHtml(shopHref)}">Visit ${escapeHtml(shop.name)}</a>
</div>
${inlineImage ? `<div class="hero"><img src="${escapeHtml(inlineImage)}" alt="${escapeHtml(firstImage?.alt || product.name)}" /></div>` : ''}
<section class="card" aria-labelledby="about-heading">
<h2 id="about-heading">About this product</h2>
<p>${escapeHtml(sourceDescription)}</p>
</section>
<section class="card" aria-labelledby="shop-heading">
<h2 id="shop-heading">Sold by ${escapeHtml(shop.name)}</h2>
<dl class="info">
${shopAddress ? `<div><dt>Location</dt><dd>${escapeHtml(shopAddress)}</dd></div>` : ''}
${shop.isVerified ? `<div><dt>Status</dt><dd>Verified shop on DukaanHub</dd></div>` : ''}
${shop.deliveryEnabled ? `<div><dt>Delivery</dt><dd>${Number(shop.deliveryFee) > 0 ? `${escapeHtml(formatRupees(Number(shop.deliveryFee)))} delivery fee` : 'Free delivery'}</dd></div>` : ''}
${shop.pickupEnabled ? `<div><dt>Pickup</dt><dd>Available at the shop</dd></div>` : ''}
</dl>
</section>
<p class="note">Prices in Indian Rupees (INR). Pay ${escapeHtml(shop.name)} directly by UPI. <a href="/marketplace">Browse shops</a></p>
</main>
<footer>DukaanHub · Your shop, online · <a href="/">Home</a> · <a href="/marketplace">Marketplace</a> · <a href="/clinics">Clinics</a> · <a href="/salons">Salons</a></footer>
</body>
</html>`;
}

export const seoService = {
  async storefrontPage(slug: string): Promise<string | null> {
    if (!slug || slug.length > 120) return null;
    const shop = await findStorefront(slug);
    if (!shop) return null;
    return buildStorefrontHtml(shop);
  },

  async productPage(shopSlug: string, productSlug: string): Promise<string | null> {
    if (!shopSlug || shopSlug.length > 120 || !productSlug || productSlug.length > 160) return null;
    const product = await findProduct(shopSlug, productSlug);
    if (!product) return null;
    return buildProductHtml(product);
  },

  async sitemapXml(): Promise<string> {
    const base = webBase();
    const shops = await prisma.shop.findMany({
      where: publicShopWhere(),
      select: { slug: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
    });

    const staticPages = ['/', '/marketplace', '/clinics', '/salons', '/contact', '/terms', '/privacy', '/refund-policy'].map(
      (path) => `<url><loc>${escapeHtml(`${base}${path}`)}</loc><changefreq>daily</changefreq><priority>${path === '/' ? '1.0' : '0.7'}</priority></url>`,
    );
    const shopPages = shops.map(
      (shop) =>
        `<url><loc>${escapeHtml(`${base}/store/${encodeURIComponent(shop.slug)}`)}</loc><lastmod>${shop.updatedAt.toISOString()}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`,
    );
    const products = await prisma.product.findMany({
      where: { isActive: true, deletedAt: null, shop: publicShopVisibility() },
      select: { slug: true, updatedAt: true, shop: { select: { slug: true } } },
      orderBy: { updatedAt: 'desc' },
    });
    const productPages = products.map(
      (product) =>
        `<url><loc>${escapeHtml(`${base}/store/${encodeURIComponent(product.shop.slug)}/product/${encodeURIComponent(product.slug)}`)}</loc><lastmod>${product.updatedAt.toISOString()}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>`,
    );

    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...staticPages, ...shopPages, ...productPages].join('\n')}\n</urlset>\n`;
  },

  robotsTxt(): string {
    const base = webBase();
    return [
      'User-agent: *',
      'Allow: /',
      'Disallow: /dashboard',
      'Disallow: /admin',
      'Disallow: /account',
      'Disallow: /orders',
      'Disallow: /cart',
      'Disallow: /checkout',
      'Disallow: /notifications',
      'Disallow: /api/',
      '',
      `Sitemap: ${base}/sitemap.xml`,
      '',
    ].join('\n');
  },
};
