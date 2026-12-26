# DukaanHub

Multi-tenant SaaS marketplace and online store builder for local shops.

Every shop gets a public storefront, a private dashboard, direct UPI payments and a subscription plan. The
marketplace helps customers find nearby shops. DukaanHub never holds customer order payments.

**Current state: Phases 1–9 (Foundation, Shops and catalogue, Marketplace and storefronts, Orders and payments,
Staff and live updates, Plans and billing, Analytics, customer insights, PWA polish and performance, OpenAPI docs,
tenant-isolation matrix and production hardening, Clinics and appointments) are implemented and verified.** See
[docs/PHASES.md](docs/PHASES.md) for the checklist and verification log of each phase.

## What works today

- Customer / shop-owner registration and sign-in with short-lived JWT access tokens and rotating, hashed
  refresh tokens stored in an httpOnly cookie.
- Role-based access control on the server (`CUSTOMER`, `SHOP_OWNER`, `STAFF`, `SUPER_ADMIN`).
- Tenant isolation: shop access is always checked against ownership or active staff membership. A shop ID
  from the client is never trusted.
- Session revocation on logout, "sign out everywhere", and automatic revocation when an admin suspends a user.
- Audit logs for registration, sign-in, admin suspension.
- Admin console with real platform counts, recent shops, paginated user search and suspend/restore.
- Shop-owner dashboard with real shop data, subscription state and a store-readiness checklist.
- Customer account page with a working profile update.
- Shop registration by an owner, admin approval or rejection with a reason, suspension, notification and audit
  entry. New shops start as `PENDING`. A shop becomes visible to customers only after approval and with an active
  subscription plan; creating the shop itself is free.
- Shop profile editing: address, location, opening hours, UPI details, delivery fee, logo and banner.
- Shop QR poster on the owner overview: a ready-to-print A4 PDF with the DukaanHub brand and the shop QR in the
  middle for the public store page (`/store/:slug`), plus a poster preview, copy-link button, PDF download and
  share buttons (Share sheet, WhatsApp, Facebook, X, and Instagram by copying the link).
- Product pages with share links: every active product has a public page at `/product/:shopSlug/:productSlug` and a
  server-rendered preview at `/store/:shopSlug/product/:productSlug`. Product cards and the product page have
  share buttons that open the share sheet or copy the link.
- Product management: create, edit, soft delete, stock, variants, categories and up to three validated images.
- Marketplace categories from the database, managed in the admin console and picked by owners at registration.
- Image uploads with magic-byte checks (JPEG, PNG, WebP; 1 MB). Storage is local disk by default, MinIO, or Supabase Storage (`STORAGE_DRIVER=supabase`).
- Marketplace discovery: approved shops only, search, category and city filters, pagination and optional
  nearby search by radius.
- Nearby search uses PostGIS `ST_Distance` on the geography column when the extension is present, with a
  Haversine fallback on the decimal coordinates when it is not.
- Public storefront for every approved shop: theme, categories, featured products, catalogue search, opening
  hours, contact details and UPI ID.
- Public product page at `/product/:shopSlug/:productSlug`: product images, price and discount, description,
  options, add to cart, shop details and share buttons. It reads
  `GET /api/v1/marketplace/shops/:slug/products/:productSlug`.
- Search engine visibility for approved storefronts and clinics: a server-rendered page at `/store/:slug` with the
  shop name, description, address, hours and products in plain HTML, plus title, meta description, canonical link,
  Open Graph and Twitter share tags and JSON-LD (`Store` or `MedicalClinic`). The preview image uses the banner,
  then the logo, then the first product image, then the DukaanHub icon.
- Product link previews: a server-rendered page at `/store/:shopSlug/product/:productSlug` for active products of
  approved shops, with title, description, canonical link, Open Graph (`product` type, price, currency,
  availability) and Twitter tags, and `Product` JSON-LD with an `Offer`. Sitemap at `/sitemap.xml` lists shops and
  active products; rules at `/robots.txt`. The interactive pages at `/shop/:slug`, `/clinics/:slug` and
  `/product/:shopSlug/:productSlug` also set their title, description and share tags and point their canonical
  link to the `/store/...` preview URL.
- Storefront customization studio: accent colour, font, layout, hero text and image, announcement bar, section
  toggles and live preview. Drafts are saved separately; publishing creates a new revision.
- Clinics and appointments: a doctor or clinic opens a clinic profile (doctor name, specialty, qualification,
  registration number, bio, consultation fee and default slot length) on a shop-owner account without a shop. It
  goes through the same admin approval flow as a shop and is hidden until approved.
- Clinic dashboard: edit the clinic profile, pause new bookings, add one time slot, generate slots for a date
  range and chosen weekdays in the clinic time zone, block or unblock a slot, and delete an unbooked slot.
- Public clinic directory at `/clinics` with text, specialty and city filters, and a clinic page at `/clinics/:slug`
  with the doctor profile and open slots for the next 14 days.
- Patient reservations: a signed-in patient picks an open slot, sends the patient name, phone and a reason, and
  gets a `PENDING` appointment. A conditional slot claim means two patients cannot take the same slot. Patients
  see only their own bookings at `/bookings` and can cancel before the appointment starts; the slot opens again.
- Clinic appointment flow for the owner or an accepted manager: confirm, complete, mark no-show, cancel or decline
  with a reason. Every change notifies the patient and updates the slot.
- One-shop cart with live stock checks, quantity changes and a minimum-order guard.
- Checkout with delivery or pickup, an address snapshot, server-side totals (price, tax, delivery fee) and a
  transactional order create: stock is reduced, the order, items, history, payment and delivery rows are written,
  and the cart is cleared in one database transaction.
- Customer order list and order page with progress history, UPI QR code, UPI ID and payment proof upload.
- Owner order console: accept, reject, prepare, ready for pickup, out for delivery, deliver or cancel, with notes.
- Manual UPI payment check: the owner sees the proof and either marks the order paid or rejects it with a reason.
- Staff accounts: the owner invites an existing account by email, chooses a role (manager, order manager or
  delivery rider) and the invitee accepts or declines. Access needs an active, accepted membership.
- Delivery assignment: assign a delivery to staff or an outside rider, then follow assigned, on the way,
  delivered or failed. A delivery rider sees only their own deliveries.
- Notification centre for every signed-in user: order, payment, staff and delivery events, unread counts and
  mark read.
- Shop owners get a browser notification, an in-app toast and a chime on each new order. Turn alerts on from the
  dashboard banner or the notifications page.
- Live updates with Socket.IO. The handshake checks the access token, and each socket joins only its own user
  room and the shops the user may work in.
- Background web push with VAPID keys, so new-order alerts also arrive when the dashboard or installed app is
  closed. Without keys, alerts show while the dashboard is open, and the in-app centre and sockets still work.
- Two subscription plans served from the database and shown on the public pricing page and the owner plan page:
  **Monthly plan** at ₹299 per month and **Yearly plan** at ₹3,000 for one year. Both include all features:
  unlimited products and up to 10 staff accounts.
- Each plan has one fixed billing cycle. The server takes the cycle and the amount from the plan, so the payment
  period is one month for the Monthly plan and twelve months for the Yearly plan.
- Subscribe and renew a plan with Razorpay Checkout (UPI only). Razorpay confirms the payment and the plan starts
  automatically. Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` in `backend/.env` (see
  `.env.example`). Customer order payments in shops stay manual UPI.
- Plan periods: active, then a grace period after the paid end date, then expired. Renewals add to the current
  end date. Limits follow the plan while active or in grace.
- Plan-first rule: a new shop owner can create the shop without paying, but the shop stays hidden from customers
  until the platform team approves it and a plan is active. Adding products and inviting staff also need an active
  plan (`403 PLAN_REQUIRED` with no plan, `403 PLAN_INACTIVE` after the plan ends). Existing products and staff
  stay safe, and a renewal reopens the shop and unlocks both again.
- Password reset and email verification links, reviews and owner replies, saved addresses, favourite shops, coupons at checkout, open/closed badges, directions links, owner new-order email and sound, and legal pages (Terms, Privacy, Refund, Contact).
- Approved shops without a plan, and shops with an expired or cancelled plan, are hidden from customers:
  marketplace, storefront, clinic pages, search pages, sitemap, cart and new bookings. Nothing is deleted. The
  owner keeps the dashboard, products and orders, and the shop shows again when a new plan is active.
- Admin shop management: shop list, shop detail with owner, plan, recent payments and counts, featured and
  verified flags, plus the plan payment queue.
- Owner analytics page: paid sales, paid orders, average order value, repeat customers and change against the
  previous period, a daily paid sales chart, top products, orders by status, and customer insights (new, repeat,
  average spend, top customers, lapsed customers after 60 days without an order), for 7, 30 or 90 days.
- Admin overview analytics: marketplace sales, plan revenue, new customers and shops, top shops by sales and
  active plans.
- Installable PWA: manifest with app shortcuts and icons, an in-app install bar when the browser offers it, a
  "new version is ready" bar, cached app shell and images, and an offline bar that keeps the open page visible.
  API responses are never cached.
- Performance: each page loads in its own chunk, common libraries sit in long-lived vendor chunks, the socket
  client loads only after sign-in, API responses are gzip compressed, public catalogue responses carry short
  cache headers, signed-in responses are marked `private, no-store`, and orders have indexes for analytics queries.
- OpenAPI 3.0 document at `/api/docs/openapi.json` and a self-hosted Swagger UI at `/api/docs`, built from the
  live Express route table with tag, summary, access rule and error responses per operation. A test fails when a
  mounted route is missing from the docs. On by default outside production; set `API_DOCS_ENABLED=false` to hide
  it, or `true` to show it.
- Production hardening: Helmet security headers (including a Content-Security-Policy) on every API response,
  Content-Security-Policy and Permissions-Policy headers in both Nginx configs, a 1 MB JSON body cap with clean
  `413` and `400` answers, and startup checks that refuse production with insecure cookies, wildcard or plain-http
  CORS origins, a placeholder JWT secret or half-set VAPID keys.
- Full PostgreSQL data model for all phases (see `backend/prisma/schema.prisma`).
- Jest + Supertest tests for auth, refresh rotation, RBAC, admin actions, shop approval, discovery visibility,
  cart, checkout, order flow, payment proof, staff, deliveries, notifications, push subscriptions, plans,
  subscription payments, expiry and grace, analytics, response compression, cache headers, analytics indexes,
  OpenAPI coverage, security headers, production env rules, and a tenant-isolation matrix over every private
  route (unauthenticated, wrong role, cross-tenant IDs, pending staff invites).

## Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, shadcn-style components, Lucide, React Router, Zustand, TanStack Query, React Hook Form, Zod, Vite PWA |
| Backend | Node.js, Express, TypeScript (strict), REST `/api/v1`, JWT, Zod, Helmet, express-rate-limit, bcryptjs |
| Database | PostgreSQL 16 + PostGIS, Prisma ORM (Neon Free Postgres on the free hosting setup) |
| Infrastructure | Docker Compose, Nginx, MinIO, Supabase Storage or local disk for image uploads; Cloudflare Pages proxy for free hosting |

For free cloud hosting with no payment card, see [docs/DEPLOYMENT-FREE.md](docs/DEPLOYMENT-FREE.md)
(Cloudflare Pages + Railway or Render + Neon Free Postgres + Supabase Storage). Plan payments stay on
Razorpay as before. Email defaults to `console` locally; the free guide uses Resend Free (no card) for
real reset and verification emails.

## Quick start with Docker

```bash
cp .env.example .env
# Set a strong JWT_ACCESS_SECRET and MinIO password in .env
openssl rand -hex 32     # paste this into JWT_ACCESS_SECRET

docker compose up --build
```

- Web app: http://localhost:8080
- API: http://localhost:4000/api/v1/health
- API reference (optional in production): http://localhost:4000/api/docs when `API_DOCS_ENABLED=true`

The API container runs `prisma migrate deploy` on start. Seed demo data once:

```bash
docker compose exec -e SEED_DEMO_PASSWORD='Dukaan@123' api npx --yes tsx prisma/seed.ts
```

`npx prisma db seed` fails in the runtime image because `tsx` is not installed there.

## Local development (no Docker)

Requirements: Node.js 20+ and a PostgreSQL 16 database. PostGIS is optional locally; without it, spatial
queries fall back to decimal coordinates.

```bash
cp .env.example .env            # set DATABASE_URL and JWT_ACCESS_SECRET
npm install
npm run db:migrate --workspace backend
npm run db:seed --workspace backend
npm run dev:api                 # http://localhost:4000
npm run dev:web                 # http://localhost:3001 (proxies /api)
```

Development notes:

- CORS accepts any origin when `NODE_ENV` is not `production`, so preview hosts and tunnels work. Production
  allows only `CORS_ORIGINS`.
- The service worker is not registered by the dev server. Run a production build to test install and offline
  behaviour.

No PostgreSQL installed? Start the bundled development database (downloads PostgreSQL binaries from npm):

```bash
npm run dev:db --workspace backend
# then use: postgresql://dukaanhub:dukaanhub@localhost:55432/dukaanhub
```

Set `DATABASE_URL` to that address in `backend/.env` or in the root `.env`. The API and all database
scripts read `backend/.env` first, then the root `.env`.

## Demo accounts (from the seed script)

| Role | Email | Password |
| --- | --- | --- |
| Super admin | `admin@dukaanhub.com` | `Dukaan@123` |
| Shop owner | `owner@royalfashion.in` | `Dukaan@123` |
| Doctor / clinic owner | `doctor@sunriseclinic.in` | `Dukaan@123` |
| Customer | `customer@example.com` | `Dukaan@123` |

Change or remove these before any real deployment. Override the seed password with `SEED_DEMO_PASSWORD`.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev:api` | API with reload (port 4000) |
| `npm run dev:web` | Vite dev server (port 3001) |
| `npm run build` | Type-check and build API + web |
| `npm test` | Jest + Supertest API tests |
| `npm run db:migrate --workspace backend` | Create/apply a development migration |
| `npm run db:deploy --workspace backend` | Apply committed migrations |
| `npm run db:seed --workspace backend` | Seed plans, categories, demo accounts and two shops |
| `npm run db:spatial --workspace backend` | Add PostGIS column, trigger and GiST index (when available) |
| `npm run icons --workspace frontend` | Regenerate PWA icons |

## API (v1)

All responses use one shape:

```json
{ "success": true, "data": {}, "meta": {} }
{ "success": false, "error": { "code": "FORBIDDEN", "message": "..." } }
```

| Method | Path | Access |
| --- | --- | --- |
| GET | `/api/v1/health` | Public |
| POST | `/api/v1/auth/register` | Public |
| POST | `/api/v1/auth/login` | Public |
| POST | `/api/v1/auth/refresh` | Refresh cookie |
| POST | `/api/v1/auth/logout` | Refresh cookie |
| POST | `/api/v1/auth/logout-all` | Signed in |
| GET | `/api/v1/auth/me` | Signed in |
| PATCH | `/api/v1/auth/me` | Signed in |
| GET | `/api/v1/subscription/plans` | Public |
| GET | `/api/v1/owner/context` | Shop owner / admin |
| GET | `/api/v1/owner/shop` | Shop owner / admin |
| GET | `/api/v1/owner/shop/qr` | Shop owner (share link, QR image and branded PDF poster) |
| GET | `/api/v1/owner/shops/:shopId` | Owner, active staff or admin |
| GET | `/api/v1/admin/dashboard` | Super admin |
| GET | `/api/v1/admin/users` | Super admin |
| PATCH | `/api/v1/admin/users/:userId/status` | Super admin |
| POST | `/api/v1/shops` | Signed in (one shop per owner) |
| GET | `/api/v1/marketplace/categories` | Public |
| GET | `/api/v1/marketplace/cities` | Public |
| GET | `/api/v1/marketplace/shops/:slug/products/:productSlug` | Public |
| GET | `/api/v1/marketplace/shops` | Public (search, category, city, lat/lng/radius, page) |
| GET | `/api/v1/marketplace/shops/:slug` | Public (storefront, category filter, search, page) |
| GET | `/store/:slug` | Public (crawlable storefront or clinic page with meta tags and JSON-LD) |
| GET | `/sitemap.xml` | Public (home, marketplace, clinics and approved storefronts) |
| GET | `/robots.txt` | Public (crawl rules and sitemap link) |
| GET | `/api/v1/owner/storefront` | Shop owner |
| PUT | `/api/v1/owner/storefront` | Shop owner (saves a draft) |
| POST | `/api/v1/owner/storefront/publish` | Shop owner (creates a live revision) |
| GET | `/api/v1/cart` | Signed in (own cart) |
| POST | `/api/v1/cart/items` | Signed in (one shop per cart) |
| PATCH | `/api/v1/cart/items/:itemId` | Signed in (own cart item) |
| DELETE | `/api/v1/cart/items/:itemId` | Signed in (own cart item) |
| DELETE | `/api/v1/cart` | Signed in (clear cart) |
| GET | `/api/v1/clinics` | Public (approved clinics; search, specialty, city, page) |
| POST | `/api/v1/clinics` | Shop owner (register a clinic, starts `PENDING`) |
| GET | `/api/v1/clinics/:slug` | Public (clinic profile and open slots for the next `days`, default 14) |
| GET | `/api/v1/bookings` | Signed in (own appointments) |
| POST | `/api/v1/bookings` | Signed in (reserve an open slot) |
| GET | `/api/v1/bookings/:bookingId` | Signed in (own appointment) |
| POST | `/api/v1/bookings/:bookingId/cancel` | Signed in (own appointment before it starts) |
| GET | `/api/v1/owner/clinic` | Clinic owner / accepted manager |
| PUT | `/api/v1/owner/clinic` | Clinic owner |
| GET | `/api/v1/owner/clinic/slots` | Clinic owner / accepted manager |
| POST | `/api/v1/owner/clinic/slots` | Clinic owner / accepted manager |
| POST | `/api/v1/owner/clinic/slots/generate` | Clinic owner / accepted manager |
| PATCH | `/api/v1/owner/clinic/slots/:slotId` | Clinic owner / accepted manager (block or unblock) |
| DELETE | `/api/v1/owner/clinic/slots/:slotId` | Clinic owner / accepted manager (unbooked slots only) |
| GET | `/api/v1/owner/clinic/bookings` | Clinic owner / accepted manager |
| GET | `/api/v1/owner/clinic/bookings/:bookingId` | Clinic owner / accepted manager |
| PATCH | `/api/v1/owner/clinic/bookings/:bookingId/status` | Clinic owner / accepted manager |
| GET | `/api/v1/orders/checkout-summary` | Signed in (quote for a delivery method) |
| POST | `/api/v1/orders` | Signed in (checkout) |
| GET | `/api/v1/orders` | Signed in (own orders) |
| GET | `/api/v1/orders/:orderId` | Signed in (own order) |
| POST | `/api/v1/orders/:orderId/cancel` | Signed in (own order, before acceptance) |
| POST | `/api/v1/orders/:orderId/payment-proof` | Signed in (multipart `proof`, own order) |
| GET | `/api/v1/owner/orders` | Shop owner (own shop only) |
| GET | `/api/v1/owner/orders/:orderId` | Shop owner (own shop only) |
| PATCH | `/api/v1/owner/orders/:orderId/status` | Shop owner |
| POST | `/api/v1/owner/orders/:orderId/payment/verify` | Shop owner |
| POST | `/api/v1/owner/orders/:orderId/payment/reject` | Shop owner / staff |
| GET | `/api/v1/owner/staff` | Shop owner |
| POST | `/api/v1/owner/staff` | Shop owner (invite by email) |
| PATCH | `/api/v1/owner/staff/:staffId` | Shop owner (role or active flag) |
| DELETE | `/api/v1/owner/staff/:staffId` | Shop owner (pause access) |
| GET | `/api/v1/staff/invites` | Signed in (own invites) |
| POST | `/api/v1/staff/invites/:staffId/accept` | Signed in (own invite) |
| POST | `/api/v1/staff/invites/:staffId/decline` | Signed in (own invite) |
| GET | `/api/v1/owner/deliveries` | Owner / staff (riders see their own) |
| GET | `/api/v1/owner/deliveries/:deliveryId` | Owner / staff |
| PATCH | `/api/v1/owner/deliveries/:deliveryId/assign` | Owner / manager |
| PATCH | `/api/v1/owner/deliveries/:deliveryId` | Owner / staff |
| GET | `/api/v1/notifications` | Signed in (own list) |
| GET | `/api/v1/notifications/unread-count` | Signed in |
| POST | `/api/v1/notifications/:notificationId/read` | Signed in (own row) |
| POST | `/api/v1/notifications/read-all` | Signed in |
| GET | `/api/v1/push/public-key` | Public |
| POST | `/api/v1/push/subscriptions` | Signed in |
| DELETE | `/api/v1/push/subscriptions` | Signed in (own endpoint) |
| WS | `/socket.io` | Access token in the handshake |
| GET | `/api/v1/owner/subscription` | Shop owner (own plan and payments) |
| POST | `/api/v1/owner/subscription/razorpay/order` | Shop owner (create a Razorpay order for a plan) |
| POST | `/api/v1/owner/subscription/razorpay/verify` | Shop owner (verify the Razorpay payment) |
| POST | `/api/v1/subscription/razorpay/webhook` | Razorpay webhook (signature checked) |
| GET | `/api/v1/admin/subscriptions` | Super admin |
| POST | `/api/v1/admin/subscriptions/:paymentId/approve` | Super admin (legacy manual payments only) |
| POST | `/api/v1/admin/subscriptions/:paymentId/reject` | Super admin (legacy manual payments only) |
| GET | `/api/v1/admin/shops/:shopId` | Super admin |
| PATCH | `/api/v1/admin/shops/:shopId` | Super admin (featured and verified flags) |
| GET | `/api/v1/owner/analytics/overview` | Shop owner (own shop) |
| GET | `/api/v1/owner/analytics/sales` | Shop owner (own shop) |
| GET | `/api/v1/owner/analytics/products` | Shop owner (own shop) |
| GET | `/api/v1/owner/analytics/customers` | Shop owner (own shop) |
| GET | `/api/v1/admin/analytics/overview` | Super admin |
| GET | `/api/v1/owner/categories` | Shop owner |
| POST | `/api/v1/owner/categories` | Shop owner |
| PATCH | `/api/v1/owner/categories/:categoryId` | Shop owner |
| DELETE | `/api/v1/owner/categories/:categoryId` | Shop owner |
| GET | `/api/v1/owner/products` | Shop owner |
| POST | `/api/v1/owner/products` | Shop owner |
| GET | `/api/v1/owner/products/:productId` | Shop owner |
| PATCH | `/api/v1/owner/products/:productId` | Shop owner |
| DELETE | `/api/v1/owner/products/:productId` | Shop owner (soft delete) |
| POST | `/api/v1/owner/products/:productId/images` | Shop owner (multipart `images`, max 3) |
| DELETE | `/api/v1/owner/products/:productId/images/:imageId` | Shop owner |
| POST | `/api/v1/owner/uploads` | Shop owner (multipart `file`) |
| PATCH | `/api/v1/owner/shop` | Shop owner |
| GET | `/api/v1/admin/shops` | Super admin |
| PATCH | `/api/v1/admin/shops/:shopId/status` | Super admin |
| GET | `/api/v1/admin/categories` | Super admin |
| POST | `/api/v1/admin/categories` | Super admin |
| PATCH | `/api/v1/admin/categories/:categoryId` | Super admin |

The OpenAPI 3.0 document is at `/api/docs/openapi.json` and the Swagger UI is at `/api/docs`. It is generated
from the mounted Express routers, so it matches the table above; a test fails if a route is added without docs.
The docs are on by default when `NODE_ENV` is not `production`; set `API_DOCS_ENABLED=true` or `false` to
override. Error answers use stable codes: `400` `BAD_JSON`, `413` `PAYLOAD_TOO_LARGE` (JSON body over 1 MB),
`422` `VALIDATION_ERROR` with `error.details`.

## Repository layout

```
backend/
  prisma/            schema.prisma, migrations, seed, optional PostGIS SQL
  src/
    config/          validated environment
    controllers/     thin HTTP adapters
    services/        business logic (includes seo.service.ts for storefront pages, sitemap and robots)
    middleware/      auth, RBAC, validation, rate limits, request context
    routes/v1/       versioned routers (`apiRouteMounts` is the single mount list)
    docs/            OpenAPI 3.0 builder (walks the mounted routers)
    validators/      Zod schemas
  tests/             Jest + Supertest (auth, RBAC, tenant-isolation matrix, OpenAPI, hardening, orders)
frontend/
  src/
    components/ui/   design system
    components/layout/ public, owner, admin and account layouts
    pages/           home, marketplace, storefront, auth, account, owner, admin, offline, 404
    stores/          Zustand auth store
    lib/             API client, query client, page meta hook (seo.ts), helpers
  public/            manifest assets, offline fallback
nginx/               production reverse proxy example
docker-compose.yml   local stack: Postgres+PostGIS, API, web, MinIO
docs/DEPLOYMENT-FREE.md  free hosting: Cloudflare Pages, Railway/Render, Neon, Supabase Storage
```

## Security notes

- Access tokens live in memory in the browser. Refresh tokens are opaque, hashed in the database and sent only
  as an httpOnly cookie scoped to `/api/v1/auth`.
- Refresh token reuse revokes the whole token family.
- Every protected route re-loads roles and account status from the database.
- Tenant access always resolves the shop from the database before checking ownership or staff membership.
  Staff access needs an accepted, active membership.
- Clinic routes resolve the clinic from the session and require `Shop.kind = CLINIC`. Slots and appointments are
  always filtered by that clinic, so another clinic's IDs return `404`. A patient booking query always includes the
  signed-in user as the patient.
- A socket joins only its own user room and the shops the signed-in user may work in.
- Rate limits apply globally and more strictly to auth routes. JSON bodies are capped at 1 MB; uploads at 1 MB
  per file with magic-byte type checks.
- Helmet sets `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and
  related headers on API answers and removes `X-Powered-By`. Both Nginx configs send a strict CSP
  (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'self'`), `Permissions-Policy` and HSTS at the
  edge. The docs page uses its own narrower policy so the Swagger UI script can run.
- The server-rendered `/store/:slug` page escapes every value from the database and sends a CSP with
  `script-src 'none'` and `style-src 'unsafe-inline'` (styles only, no scripts). Only approved, non-deleted shops
  are shown; other slugs get a `404` with `noindex`.
- In `NODE_ENV=production` the API refuses to start when `COOKIE_SECURE=false`, when `CORS_ORIGINS` is empty,
  contains `*` or a non-local `http://` origin, when `JWT_ACCESS_SECRET` looks like a placeholder, or when only
  one VAPID key is set.
- Logs redact passwords, tokens, cookies and UPI transaction references.
- No secrets are committed. `backend/.env` and `.env` are gitignored.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for design decisions,
[docs/DEPLOYMENT-FREE.md](docs/DEPLOYMENT-FREE.md) for the free hosting setup, and
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the Oracle VM + Netlify setup.
