# Build phases

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Repository, tooling, Prisma schema, auth, RBAC, tenant isolation base, layouts, PWA shell, tests, Docker | **Done** |
| 2 | Shop registration and approval, shop profile editing, categories, products, image uploads (MinIO) | **Done** |
| 3 | Marketplace home with discovery, PostGIS nearby search, storefronts, storefront customization studio | **Done** |
| 4 | Cart, checkout, transactional order creation, owner order flow, UPI QR and proof upload, manual payment verification | **Done** |
| 5 | Delivery assignment, staff accounts, Socket.IO notifications, in-app notification centre, web push | **Done** |
| 6 | Subscription plans, subscribe + manual verification, expiry and grace period, admin shop management | **Done** |
| 7 | Analytics, customer insights, PWA polish, performance | **Done** |
| 8 | Full API tests (orders, payments, subscriptions), tenant-isolation matrix, OpenAPI/Swagger, production hardening | **Done** |
| 9 | Clinics and appointments: clinic profiles, time slots, patient reservations, tenant checks, UI and tests | **Done** |

## Phase 1 checklist

- [x] npm workspaces for backend and frontend
- [x] TypeScript strict mode on both apps
- [x] Environment validation with Zod; no hardcoded secrets
- [x] Complete Prisma schema for all planned models
- [x] Password hashing, JWT access tokens, rotating refresh tokens
- [x] Register, login, refresh, logout, logout-all, me, profile update
- [x] Server-side roles (`CUSTOMER`, `SHOP_OWNER`, `STAFF`, `SUPER_ADMIN`)
- [x] Tenant access service and protected owner routes
- [x] Admin dashboard data and user suspension with audit logs
- [x] Seed: plans, marketplace categories, three users, two approved shops
- [x] Jest + Supertest: auth, refresh rotation, RBAC, tenant isolation, admin suspension
- [x] Public, owner, admin and account layouts; design system; loading, empty and error states
- [x] PWA manifest, service worker, icons, offline fallback, no API caching
- [x] Dockerfiles, Compose (PostGIS), Nginx config, env example, README
- [x] Optional PostGIS migration script

### Phase 1 verification (13 Dec 2026)

- `npx tsc -p tsconfig.build.json` passes for the API; `npm run build` passes for the web app.
- Jest: 3 suites, 22 tests pass (auth, refresh rotation and reuse, RBAC, tenant isolation, admin suspension).
- Browser checks against a production build: home page with database-driven plans, admin sign-in and dashboard
  counts, admin user list, owner dashboard with real shop and subscription data, customer registration, profile
  update that persists after reload, and the footer guard for a customer opening `/admin`.

## Phase 2 checklist

- [x] Shop registration (`POST /api/v1/shops`): owner from the session, one shop per owner, `status = PENDING`
- [x] Unique slugs with reserved-word handling; `Shop.bannerUrl` migration
- [x] Shop profile editing (`PATCH /api/v1/owner/shop`) for address, location, hours, UPI, fees, logo and banner
- [x] Image uploads: Multer memory storage, 1 MB limit, magic-byte validation (JPEG, PNG, WebP), local disk or MinIO
- [x] Products: create, list, read, update, soft delete, stock, variants, SKU, category and feature flag
- [x] Product images: attach and remove; plan product limit enforced only for an active subscription
- [x] Owner product categories and public marketplace categories
- [x] Admin shop list with status filter, approve, reject with reason, suspend, and audit + notification entries
- [x] Admin marketplace category create, rename, hide and show
- [x] Jest + Supertest: 7 suites, 49 tests, including cross-tenant product, category and image isolation
- [x] Owner and admin UI for shops, products, categories and uploads

### Phase 2 verification (13 Dec 2026)

- `npx tsc -p tsconfig.build.json` passes for the API; `npm run build` passes for the web app.
- Jest: 7 suites, 49 tests pass.
- Browser checks against a production build: signed in as a shop owner, created a product with an uploaded PNG,
  saw the image load, edited its price, deleted it and confirmed it left the list after reload; saved shop profile
  changes (delivery fee, logo) that persisted; registered a new shop owner, submitted a shop as `PENDING`,
  approved it in the admin console and saw it in the `APPROVED` filter; added, renamed and hid a marketplace
  category and confirmed the public list followed.
- Not run: Docker Compose, PostGIS and Nginx (Docker is not available in this environment).

## Phase 3 checklist

- [x] Marketplace home at `/marketplace` with search, category chips, city filter and pagination
- [x] Near-me search with browser geolocation, a radius choice and distance on each shop card
- [x] PostGIS `ST_Distance` path on the classified geography column, with a Haversine fallback
- [x] Discovery reads only `APPROVED`, non-deleted shops; pending, rejected and suspended shops stay hidden
- [x] Public storefront at `/shop/:slug` with theme, category filter, catalogue search, featured products and shop details
- [x] Storefront studio at `/dashboard/storefront`: accent, font, layout, columns, hero text and image, announcement, section toggles, live preview
- [x] Draft and publish flow: saving a draft never changes the public storefront; publishing writes a new `ShopThemeRevision`
- [x] Owner storefront routes resolve the shop from the session and require the `SHOP_OWNER` role
- [x] Jest + Supertest: discovery visibility, filters, radius, storefront product scoping, theme draft/publish and tenant isolation

### Phase 3 verification (14 Dec 2026)

- `npx tsc -p tsconfig.build.json` passes for the API; `npm run build` passes for the web app.
- Jest: 9 suites, 66 tests pass (including the new discovery and storefront suites).
- Browser checks against a production build with the seeded Royal Fashion shop:
  - `/marketplace` listed the three approved shops, the category chip reduced the list to two fashion shops, and
    the public storefront opened with categories, featured products, contact details and opening hours.
  - A storefront category filter showed only the two Accessories products.
  - With the browser geolocation set to Pune, "Use my location" returned Royal Fashion at 0 m and Spice Bazaar
    at 800 m, in distance order, and left the shop without coordinates out.
  - In the studio, Rose accent and a new hero heading were saved as a draft. The public storefront still showed
    the default teal theme and old heading. Publishing showed "Live · revision 1" and the public storefront then
    used the rose accent and the new heading.
- Not run: PostGIS itself (the development database has no PostGIS extension, so the Haversine fallback ran),
  Docker Compose and Nginx.

## Phase 4 checklist

- [x] Cart scoped to the signed-in user: add, change quantity, remove and clear, with one shop per cart
- [x] Live stock checks on every cart change; hidden products and unapproved shops are refused
- [x] Checkout quote and order create with server-side prices, tax, delivery fee and minimum-order check
- [x] Transactional order create: conditional stock decrement, order, items, history, payment and delivery rows, cart cleared
- [x] Delivery or pickup per shop settings, with a delivery address snapshot on the order
- [x] Customer order list, order page, progress history and cancel before acceptance (stock restored once)
- [x] UPI QR code and UPI ID per order, built from the shop UPI details and the order total
- [x] Payment proof upload (JPEG/PNG/WebP, 1 MB) and manual owner check: mark paid or reject with a reason
- [x] Owner order console with status moves, notes and the same server-side transition rules
- [x] Tenant checks on every route: the customer ID and the shop ID always come from the session
- [x] Jest + Supertest: cart, checkout, stock, totals, transitions, payment checks and cross-tenant isolation

### Phase 4 verification (14 Dec 2026)

- `npx tsc -p tsconfig.build.json` passes for the API; `npm run build` passes for the web app.
- Jest: 10 suites, 84 tests pass, including 18 new cart, checkout, order and payment tests.
- Browser checks against a production build with the seeded Royal Fashion shop:
  - Added a product to the cart from the storefront. The header count changed to 1 and `/cart` showed the real line,
    subtotal ₹899, tax ₹45 and total ₹944.
  - `/checkout` with delivery showed the address form and a quote of ₹899 + ₹45 tax + ₹49 delivery = ₹993. The
    placed order opened at `/orders/:id` with the UPI QR code and the UPI ID `royalfashion@upi`.
  - Uploaded a payment image and reference; the order changed to “Checking payment” and showed the proof link
    `/uploads/payments/<file>.png`.
  - The owner then verified the payment (paid), accepted the order and moved it to preparing. The customer order
    page showed `PREPARING` and `PAID` with the full history. An owner token on `/orders/:id` returned 404.
- Not viewed: the owner order screens in the browser. The cloud browser lost its preview sign-in during the check,
  so the owner steps were verified through the live API and database only.
- Not run: Docker Compose, Nginx and PostGIS (Docker is not available in this environment).

## Phase 5 checklist

- [x] Staff accounts: invite an existing account by email, pick a role, accept or decline the invite
- [x] Staff access needs an active, accepted membership; the shop always comes from the session
- [x] Staff roles: manager (orders, payments, deliveries), order manager (orders and payments), delivery rider
- [x] Plan `staffLimit` enforced for an active subscription; deactivation removes the `STAFF` role when unused
- [x] Delivery assignment to accepted staff or an outside rider, with a status flow that follows the order
- [x] Delivery riders see and update only the deliveries assigned to them
- [x] Notification centre for every signed-in user: list, unread count, mark one or all read
- [x] Socket.IO with a token handshake; each socket joins its user room and only its own shop rooms
- [x] Live events on new orders, status changes, payment proof, payment checks, cancellations, staff and deliveries
- [x] Optional browser push with VAPID keys and a `PushSubscription` table; endpoints are per user
- [x] Jest + Supertest: staff invite/accept/isolation, delivery scope, notification and push isolation

### Phase 5 verification (14 Dec 2026)

- `npx tsc -p tsconfig.build.json` passes for the API; `npm run build` passes for the web app.
- Jest: 13 suites, 105 tests pass, including 21 new staff, delivery and notification tests.
- API and socket check against the running server:
  - The owner invited `customer@example.com` as order manager. The invitee saw one invite, accepted it, and then
    could read `/owner/orders` (200). The owner received a `staff.accepted` notification.
  - A Node socket client signed in with the customer token received `order.status | Order out for delivery`
    within a second of the owner changing the order. The order and its delivery both moved to out for delivery.
  - `/push/public-key` reported `enabled: true` after adding development VAPID keys.
- Browser checks against a production build:
  - `/notifications` showed 2 unread notifications (order and staff invite), and the header bell showed 2.
  - `/dashboard/staff` listed the accepted member as Active with a role selector, and the role help text followed
    the selected role (order manager, then delivery rider).
  - `/dashboard/deliveries` showed order `DH-261214-7087` as “On the way” with the customer phone, delivery address,
    an assign control and “Mark delivered”.
- Not viewed in a browser: the staff-only deliveries area, a real browser push subscription (it needs a permission
  prompt) and live updates across two open browsers.
- Not run: Docker Compose, Nginx and PostGIS (Docker is not available in this environment).

## Phase 6 checklist

- [x] Public plan list from the database; yearly and monthly prices
- [x] Owner plan page: current plan, paid dates, days left, grace end, pending payment and payment history
- [x] Subscribe or renew with manual UPI payment: reference and/or screenshot, uploaded before a row is written
- [x] Admin payment queue: approve or reject with a reason; one pending payment per shop; a rejected request
  cannot be approved later
- [x] Approval creates or extends `ShopSubscription` and records the paid period on the `SubscriptionPayment` row
- [x] Renewal during an active or grace period adds to the current end date instead of starting today
- [x] Expiry: ACTIVE becomes PAST_DUE (grace) after the paid end date, then EXPIRED after the grace period
- [x] Grace and expiry messages to the owner, sent once; sweep runs on a timer and on subscription reads
- [x] Plan limits: product and staff limits apply while ACTIVE or in grace; expired plans block new products and
  staff invites with `PLAN_INACTIVE`
- [x] Admin shop detail with owner, counts, plan, recent payments and flags; featured and verified toggles
- [x] Jest + Supertest: plans, subscribe, approve, reject, renewal, yearly period, expiry and grace, limits,
  admin shop detail and flags, and tenant isolation for owner and admin routes

### Phase 6 verification (17 Dec 2026)

- `npx tsc -p tsconfig.build.json` passes for the API; `npm run typecheck` and `npm run build` pass for the web app.
- Jest: 14 suites, 121 tests pass, including 16 new tests in `tests/subscriptions.test.ts`.
- Browser checks against a production build and the live API:
  - Owner `/dashboard/subscription` showed the active Business plan (paid until 6 Jan 2027, 21 days left) and all
    three plans. Choosing “Renew this plan” opened the UPI form; sending `UTR-P6-DEMO-001` with a screenshot
    showed a toast and the “waiting for review” notice.
  - Admin `/admin/subscriptions` listed the payment in the In review tab with the screenshot link. Approving it
    showed “Royal Fashion is now on Business”, and the Approved tab showed the new period 6 Jan 2027 to 6 Feb 2027.
  - Admin `/admin/shops` → Manage opened the shop detail page with the plan (Business, active, 6 Jan to 6 Feb 2027,
    grace to 13 Feb 2027), counts and recent payments. The Featured toggle removed and restored the flag.
- Not viewed in a browser: the grace and expired banners on the owner page, and the reject dialog (both are covered
  by API tests).
- Not run: Docker Compose, Nginx and PostGIS.

## Phase 7 checklist (analytics and customer insights)

- [x] Owner analytics overview for 7, 30 or 90 days: paid sales, paid orders, average order value, pending payment
  amount, and change against the previous period of the same length
- [x] Daily paid sales series for the chart
- [x] Top products by paid units and revenue, snapshot names from order items
- [x] Customer insights: total, new in period, repeat buyers and repeat rate, average spend, top customers and
  lapsed customers (no order for 60 days)
- [x] Admin platform analytics: marketplace paid sales, approved plan revenue, new users and shops, top shops and
  active plan mix
- [x] Owner analytics routes are owner-only and always resolve the shop from the session; a `shopId` in the query
  is ignored
- [x] Jest + Supertest: totals, previous-period change, default window and validation, empty shop, daily series,
  top products, customer insights, admin analytics, and tenant isolation for every new route
- [x] PWA polish: manifest id, language, categories, display override and shortcuts (Marketplace, My orders, Shop
  dashboard); Apple and mobile web app meta tags; an install bar when the browser offers installation (dismissal
  is remembered, hidden in standalone mode)
- [x] PWA polish: the app shows a “new version is ready” bar and reloads on request (`registerType: 'prompt'`)
- [x] Offline behaviour: a sticky offline bar appears and the open page stays on screen; cached app shell and
  images load without a network; API and socket calls are never cached
- [x] Performance (web): every page loads on demand through `React.lazy`; long-lived vendor chunks for react,
  router, query, icons and other libraries; hidden source maps; the socket client loads only after sign-in
- [x] Performance (API): gzip compression for large responses, short public cache headers on plan and marketplace
  reads, `private, no-store` on signed-in responses and `no-store` on auth responses
- [x] Performance (database): indexes on `Order(shopId, paymentStatus, placedAt)` and `Order(shopId, placedAt)` for
  analytics and customer insight queries
- [x] Jest + Supertest: gzip, public and private cache headers, and index presence in `tests/http-performance.test.ts`

### Phase 7 verification (17 Dec 2026)

- `npx tsc -p tsconfig.build.json` passes for the API; `npm run typecheck` and `npm run build` pass for the web app.
- Jest: 16 suites, 137 tests pass. `tests/analytics.test.ts` adds 12 tests; `tests/http-performance.test.ts`
  adds 4 tests for gzip, cache headers and the new order indexes.
- Build size (web): the first load used to be one 716 kB JS file plus 37 kB CSS. It is now six chunks (app 70 kB,
  react 143 kB, vendor 157 kB, query 41 kB, icons 36 kB, router 21 kB) plus 37 kB CSS: about 495 kB raw and
  144 kB gzipped. Each page chunk (8–16 kB) loads when it is opened, and the 42 kB socket chunk loads only after
  sign-in.
- Browser checks against a production build and the live API:
  - Owner `/dashboard/analytics` showed paid sales of ₹993 from 1 paid order, average order value ₹993, the daily
    chart bar on 14 Dec, top product Handloom Cotton Kurta (1 sold, ₹899), orders by status and the customer
    insight for Riya Sharma. Switching from 7 to 30 days is done by the same query with a `days` value.
  - Admin `/admin` showed the new analytics section: marketplace sales ₹993, plan revenue ₹499 from 1 approved
    payment, 6 new customers, 3 new shops, Royal Fashion as the top shop and the active plan mix.
- Not viewed in a browser: the 7-day and 90-day views and an owner with repeat or lapsed customers (the API tests
  cover those numbers).
- PWA and performance checks in the browser:
  - The service worker registered and took control (`/sw.js`, scope `/`). `/manifest.webmanifest` served the new
    fields (shortcuts `/marketplace`, `/orders`, `/dashboard`; language `en-IN`; icons 200).
  - `/marketplace` loaded its own `marketplace-*.js` chunk on demand and showed the shop list.
  - With the network blocked, `/marketplace` reloaded from the service worker cache and still showed the page.
  - With the browser reporting offline, the bar “You are offline. Saved pages stay open. New changes wait for the
    network.” appeared above the open page and went away when the browser came back online. The headless browser
    keeps `navigator.onLine` true when its network is blocked, so this check used a simulated offline event.
  - Live API: `/api/v1/subscription/plans` returned `Content-Encoding: gzip`, `Vary: Accept-Encoding` and
    `Cache-Control: public, max-age=300, stale-while-revalidate=600`.
- Not viewed in a browser: the install bar (the headless browser does not fire `beforeinstallprompt`), the
  “new version is ready” bar and an offline reload of a signed-in page.
- Not run: Docker Compose, Nginx and PostGIS.

## Phase 8 checklist (API docs, tenant-isolation matrix, production hardening)

- [x] OpenAPI 3.0 document built from the live route table: `routes/v1/index.ts` exports `apiRouteMounts`, and
  `docs/openapi.ts` walks the same routers, so the spec cannot drift from the mounted routes
- [x] Every operation has a tag, a summary and an access rule; path parameters and common error responses are
  listed; shared `ErrorResponse` schema and `bearerAuth` security scheme
- [x] Self-hosted Swagger UI at `/api/docs` and the raw document at `/api/docs/openapi.json`, behind
  `API_DOCS_ENABLED` (default on when `NODE_ENV !== 'production'`, off in the Compose production example)
- [x] Coverage test: every mounted route is in the spec, with no extra or missing paths, and public routes have no
  security requirement while protected routes use `bearerAuth`
- [x] Helmet runs with its default Content-Security-Policy on API responses (docs route sets a narrower policy
  for the Swagger UI script); `X-Powered-By` removed
- [x] Both Nginx configs send Content-Security-Policy (`script-src 'self'`, `object-src 'none'`,
  `frame-ancestors 'self'`), Permissions-Policy, and the outer proxy also `server_tokens off`
- [x] JSON body over 1 MB returns `413 PAYLOAD_TOO_LARGE`; broken JSON returns `400 BAD_JSON`
- [x] Production env rules (`config/envRules.ts`): refuse `COOKIE_SECURE=false`, empty, wildcard or non-local
  plain-http `CORS_ORIGINS`, placeholder `JWT_ACCESS_SECRET`, and half-set VAPID keys; the API exits at start
- [x] Tenant gap fixes: an unaccepted staff invite no longer passes `requireShopAccess` or appears in
  `listOwnedShops` (`/owner/context`)
- [x] Tenant-isolation matrix test: walks all private routes for unauthenticated access (`401`), customer access
  to owner/admin routes (`403`), owner access to admin routes (`403`), unknown IDs on owner routes (4xx, never
  2xx/5xx), cross-tenant product, image, category, order, payment, delivery, staff and admin attempts with
  state-unchanged checks, and pending-invite vs accepted-staff access

### Phase 8 verification (17 Dec 2026)

- `npx tsc -p tsconfig.build.json --noEmit` passes for the API; `npm run build` passes for the web app.
- Jest: 19 suites, 160 tests pass, including 3 new suites:
  - `tests/openapi.test.ts` (5 tests): spec and UI served, 87 operations documented, every mounted route present,
    bearer security on protected routes, access descriptions and error responses.
  - `tests/hardening.test.ts` (9 tests): helmet headers on success and error answers, 1 MB body cap (`413`),
    broken JSON (`400`), and the production env rules.
  - `tests/tenant-isolation-matrix.test.ts` (9 tests): the route access matrix, cross-tenant resource attempts,
    admin action isolation and unaccepted staff invites.
- Live server: `NODE_ENV=production COOKIE_SECURE=false npx tsx src/index.ts` printed the unsafe-configuration
  message and exited with code 1.
- Browser check against the production build through the preview proxy: `/api/docs/` rendered the Swagger UI
  titled “DukaanHub API 1.0.0 OAS 3.0” with the Authorize button, 12 tags (Health, Auth, Shops, Marketplace,
  Subscription, Cart, Orders, Owner, Notifications, Push, Staff, Admin) and all operations. Screenshot:
  `review/phase8-api-docs.png`.
- Not viewed in a browser: the Nginx headers (no Nginx here) and the docs with `API_DOCS_ENABLED=false`.
- Not run: Docker Compose, Nginx and PostGIS.

## Notes for phase 8

- Analytics live in `analytics.service.ts`. Owner methods resolve the shop with `shopService.getOwnedShop(userId)`
  and never accept a shop ID. Admin analytics is global behind `requireAdmin`.
- Sales mean paid (`paymentStatus = PAID`), non-cancelled, non-rejected orders. Customer counts and order status
  totals include unpaid orders so the owner can see pending work.
- The 30-day window is today plus the 29 days before it in UTC. The previous window has the same length.
- Customer insights include every buyer of the shop (all time); “new” uses the first order inside the selected
  window, and “lapsed” means the last order is more than 60 days old.
- Tests seed orders directly through Prisma in `tests/analytics.test.ts`, which keeps expected totals explicit.

## Phase 9 checklist (clinics and appointments)

- [x] `Shop.kind` (`SHOP` or `CLINIC`) and three new tables: `ClinicProfile`, `ClinicSlot`, `Booking`; migration
  `20261219000000_phase9_clinics_bookings` applied to the development and test databases
- [x] Clinic registration at `POST /api/v1/clinics` for a shop-owner account with no shop: starts `PENDING`, goes
  through the existing admin approval flow, and creates the doctor profile in the same write
- [x] Clinic dashboard at `/dashboard/clinic`: edit doctor name, qualification, specialty, registration number,
  bio, consultation fee, default slot length and the `Accept new bookings` switch (owner only)
- [x] Slot management: add one slot, generate slots for a date range and weekdays on the clinic clock
  (`timezoneOffsetMinutes` east of UTC), block or unblock an open slot, delete a slot with no booking history;
  overlap and past-time checks; booked slots cannot be blocked or deleted
- [x] Public clinic directory at `/clinics` with text, specialty and city filters; clinic page at `/clinics/:slug`
  with the doctor profile and open slots in the next 14 days; pending, rejected and suspended clinics are hidden
- [x] Patient reservations at `/bookings` and on the clinic page: a signed-in patient reserves an open slot with
  name, phone and reason; the slot is claimed with a conditional update inside a transaction, so one slot is never
  double-booked; past, blocked, paused and unapproved slots are refused
- [x] Patient booking list, single read and cancel-before-start (reopens the slot); a patient sees only their own
  rows and another patient's ID answers `404`
- [x] Clinic appointment flow: `PENDING` → `CONFIRMED` → `COMPLETED`, plus `CANCELLED`, `REJECTED` and `NO_SHOW`;
  cancel and reject need a reason and reopen the slot; accepted managers handle slots and appointments, owner-only
  for the profile; staff of another clinic get `404`
- [x] Notifications (`booking.new`, `booking.confirmed`, `booking.cancelled`, …), socket event `booking:update` and
  audit rows for registration, profile, slots, booking create, status and patient cancel
- [x] OpenAPI: `Clinics` and `Bookings` tags, 17 new operations documented; coverage test still enforces every route
- [x] Demo seed: `Health & Clinics` category, `doctor@sunriseclinic.in` (Dr. Ananya Rao, Sunrise Clinic) with open
  slots for the next six days
- [x] Jest + Supertest: `tests/clinics.test.ts` adds 16 tests; the tenant-isolation matrix also covers
  `POST /api/v1/clinics` and the `/api/v1/bookings` routes

### Phase 9 verification (19 Dec 2026)

- `npx tsc -p tsconfig.build.json --noEmit` passes for the API; `npm run build` passes for the web app.
- Jest: 20 suites, 176 tests pass, including 16 new tests in `tests/clinics.test.ts`.
- Migration `20261219000000_phase9_clinics_bookings` applied to the development and test databases; the seed
  script adds the demo clinic and its open slots.
- Browser checks against the production build through the preview proxy:
  - `/clinics` listed the approved Sunrise Clinic (Dr. Ananya Rao, General Physician, ₹500, Pune).
  - `/clinics/sunrise-clinic` showed the doctor profile and open slots. Signed in as `customer@example.com`, picked
    a slot, sent the prefilled patient name and phone with a reason, and landed on `/bookings` with
    `BK-261219-9593`, status “Waiting for clinic”, ₹500 consultation and the selected time. Screenshots:
    `review/phase9-clinic-booking.png` and `review/phase9-bookings.png`.
  - Signed in as `doctor@sunriseclinic.in`, `/dashboard/clinic` showed the “Clinic & bookings” nav item, the profile
    form, slot generator, one-slot form, the slot list with the booked slot, and the patient appointment. Clicked
    Confirm on the appointment; it changed to Confirmed and showed Complete, No-show and Cancel. Screenshot:
    `review/phase9-owner-clinic.png`.
- Not viewed in a browser: the clinic registration form, the Generate slots / Block / Delete slot actions and the
  appointment cancel/decline dialogs (all covered by the API tests).
- Not run: Docker Compose, Nginx and PostGIS.

## Notes for phase 9

- A clinic is a `Shop` with `kind = CLINIC` and one `ClinicProfile`. One owner account owns one shop or one clinic;
  `POST /clinics` uses the same `PENDING` → admin approval flow as shops, so the admin shop screens list clinics too.
- Slots are stored in UTC. `POST /owner/clinic/slots/generate` reads `fromDate`, `toDate`, `weekdays` (JavaScript
  numbers, 0 = Sunday), `startTime`, `endTime` and `slotDurationMinutes` on the clinic clock with
  `timezoneOffsetMinutes` east of UTC (default 0, 330 for IST). It skips past times, overlaps and existing slots and
  caps a call at 500 slots.
- `Booking.slotId` is not unique. A reopened slot keeps its cancelled or rejected booking rows as history; the slot
  `status` (`OPEN`, `BOOKED`, `BLOCKED`) controls availability and the conditional `OPEN` → `BOOKED` update stops
  double-booking. Cancel and reject set the slot back to `OPEN`; complete and no-show keep it `BOOKED`.
- The owner routes live under `/owner/clinic/*` and use `requireShopRole(userId, ['MANAGER'])`; only the owner may
  call `PUT /owner/clinic`. The patient routes live under `/bookings` and always use `req.auth.userId`.
- OpenAPI tags are `Clinics` (public reads plus registration) and `Bookings` (patient routes); owner clinic routes
  are under the `Owner` tag.

## Plan update (19 Dec 2026)

- [x] Only two plans in the seed and the UI: **Monthly plan** at ₹299 per month and **Yearly plan** at ₹3,000 for
  one year. Both include the same features, with unlimited products and up to 10 staff accounts.
- [x] `SubscriptionPlan.billingCycle` (migration `20261219010000_plan_billing_cycle`). The server takes the cycle
  and amount from the plan and ignores the cycle in the request body. Approval adds one month or twelve months
  from the plan cycle.
- [x] The seed moves existing subscriptions and payments from the old Starter, Business and Enterprise plans to
  the Monthly plan, then deletes the old plans.
- [x] Home pricing and `/dashboard/subscription` show the two plan cards without a cycle toggle.

### Plan update verification (19 Dec 2026)

- `npx tsc -p tsconfig.build.json --noEmit` passes for the API; `npm run build` passes for the web app.
- Migration `20261219010000_plan_billing_cycle` applied to the development and test databases. The seed was run on
  the development database; the two old demo subscriptions and the demo payment now point at the Monthly plan and
  the Starter, Business and Enterprise plans are deleted.
- `GET /api/v1/subscription/plans` returns exactly two plans: Monthly plan (₹299, `MONTHLY`) and Yearly plan
  (₹3,000, `YEARLY`), with the same six features and limits (unlimited products, up to 10 staff accounts).
- Jest: `tests/subscriptions.test.ts`, `tests/analytics.test.ts` and `tests/tenant-isolation-matrix.test.ts`
  pass (3 suites, 37 tests). The yearly test sends the wrong cycle on purpose and checks that the plan cycle wins.
  The full suite was not run again for this small change.
- Browser checks against the production build through the preview proxy:
  - `/#pricing` showed the two plan cards: Monthly plan ₹299/month and Yearly plan ₹3,000/year (Most popular,
    “save ₹588 a year”), with no cycle toggle. Screenshot: `review/plan-home-pricing.png`.
  - Signed in as `owner@royalfashion.in`, `/dashboard/subscription` showed the current Monthly plan, both plan
    cards and the payment history. Choosing the Yearly plan opened the pay form with “Send ₹3,000 for one year to
    dukaanhub@upi (DukaanHub)”. Screenshot: `review/plan-owner-subscription.png`.
- Not done: a new payment was not sent or approved in the browser (covered by tests). Not run: Docker Compose,
  Nginx and PostGIS.

## Razorpay plan payments (19 Dec 2026)

- [x] Razorpay Checkout (UPI only) for subscription plans via `POST /owner/subscription/razorpay/order` and
  `POST /owner/subscription/razorpay/verify`. Customer order payments and clinic fees stay manual UPI.
- [x] `SubscriptionPayment.method` (`MANUAL`, `RAZORPAY`), `gatewayOrderId`, `gatewayPaymentId` and the
  `CANCELLED` status (migration `20261219020000_razorpay_subscription_payments`).
- [x] Server-side amount from the plan row, HMAC signature check, payment fetch and amount check with Razorpay,
  capture of authorized payments, and idempotent activation shared with the webhook.
- [x] `POST /api/v1/subscription/razorpay/webhook` verifies `X-Razorpay-Signature` over the raw body and handles
  `payment.captured` and `order.paid`.
- [x] Env: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`; `PLATFORM_UPI_ID` and
  `PLATFORM_UPI_NAME` removed. Production checks refuse a half-set key pair.
- [x] Owner plan page uses Razorpay Checkout with UPI-only configuration instead of the manual UTR and screenshot
  form. Admin plan payments page shows the method and Razorpay id; approve/reject remain only for legacy manual
  rows.
- [x] Jest: Razorpay order creation, signature checks, verify, capture, yearly period, renewal, webhook and
  duplicates, tenant isolation, legacy manual admin review, expiry and grace (all Razorpay HTTP calls mocked).

### Razorpay verification (19 Dec 2026)

- `npx tsc -p tsconfig.build.json --noEmit` passes for the API; `npm run build` passes for the web app.
- Migration `20261219020000_razorpay_subscription_payments` applied to the development and test databases.
- Jest: `tests/subscriptions.test.ts` (22 tests), `tests/openapi.test.ts` and `tests/hardening.test.ts` pass.
  Razorpay HTTP calls are mocked in the tests; no live Razorpay request was made.
- Live API without keys: `GET /owner/subscription` returns `gateway.enabled: false`, and the webhook returns
  `503 PAYMENT_GATEWAY_NOT_CONFIGURED`.
- Browser checks against the production build through the preview proxy:
  - Owner `/dashboard/subscription` showed the two plans with “Renew for ₹299” and “Pay ₹3,000 with UPI”, the
    note that online plan payments are not set up yet, and payment history marked “Manual UPI”. Screenshot:
    `review/razorpay-owner-plan.png`.
  - Admin `/admin/subscriptions` defaulted to All payments, showed the method and status filters, and listed the
    old demo payment as “Manual UPI”. Screenshot: `review/razorpay-admin-payments.png`.
- Not done: a real Razorpay Checkout payment, because no Razorpay keys are set in `backend/.env` in this
  environment. The keys and the webhook URL must be added before live use. Not run: Docker Compose, Nginx and
  PostGIS.

## Storefront search visibility (19 Dec 2026)

- Request: add UPI payment auto-check for shop orders and search engine visibility for storefronts. After review,
  the user asked to leave the shop UPI auto-check out. Shop order payments therefore stay manual UPI (QR, UPI ID
  and proof upload); Razorpay remains only for subscription plan payments.
- [x] Server-rendered storefront and clinic pages at `GET /store/:slug` for approved shops only: readable HTML
  with name, description, address, phone, opening hours, categories and up to 60 active products with prices.
- [x] Head tags: title, meta description, canonical link, Open Graph and Twitter tags for WhatsApp and social
  share previews, and JSON-LD (`Store` or `MedicalClinic`) with address, geo, opening hours, rating and offers.
- [x] All database values are HTML-escaped; the JSON-LD escapes `<`; the page sends its own CSP with
  `script-src 'none'` and `Cache-Control`; unapproved or unknown slugs return `404` with `X-Robots-Tag: noindex`.
- [x] `GET /sitemap.xml` lists the home page, marketplace, clinics and every approved `/store/:slug` with
  `lastmod`; `GET /robots.txt` blocks signed-in areas and points to the sitemap. Both use `PUBLIC_WEB_URL`.
- [x] `frontend/nginx.conf` proxies `/store/`, `/sitemap.xml`, `/robots.txt` and `/uploads/` to the API before the
  SPA fallback; Vite dev and preview proxies do the same; the PWA service worker denylist keeps the app shell away
  from the SEO paths.
- [x] Client-side `usePageMeta` hook sets title, description, canonical and share tags on home, marketplace,
  clinics, storefront and clinic pages. Storefront and clinic pages use `/store/:slug` as canonical. The owner
  shop profile shows both `/shop/:slug` and `/store/:slug` links.
- [x] Env/config: `PUBLIC_WEB_URL` (default `http://localhost:3001`) added to env validation, `.env.example`,
  `docker-compose.yml` and docs. Production check refuses a non-local `http://` value.
- [x] Jest: `tests/seo.test.ts` covers HTML meta/share tags/JSON-LD, HTML escaping, clinic schema, hidden shops
  (`404`, `noindex`), sitemap filtering and robots.

### Storefront search visibility verification (19 Dec 2026)

- `npx tsc -p tsconfig.build.json --noEmit` passes for the API; `npm run build` passes for the web app.
- Jest: `tests/seo.test.ts`, `tests/openapi.test.ts` and `tests/hardening.test.ts` pass (18 tests).
- Live API and preview proxy: `/robots.txt` returned the rules and sitemap link, `/sitemap.xml` listed the three
  public pages and approved shops (no pending or suspended shops), `/store/royal-fashion` returned server HTML
  with title, canonical, Open Graph/Twitter tags and `Store` JSON-LD, `/store/sunrise-clinic` returned
  `MedicalClinic`, and `/uploads/...` proxied as `image/png`.
- Browser checks against the production build through the preview proxy:
  - `/store/royal-fashion` showed the crawlable page with shop details, hours and four products. Screenshot:
    `review/seo-store-page.png`.
  - `/shop/royal-fashion` loaded the SPA and its title, meta description, canonical link (`/store/royal-fashion`),
    Open Graph/Twitter tags and `summary_large_image` updated at runtime. Screenshot:
    `review/seo-storefront-spa.png`.
- Not done: a real Google crawl, Search Console submission and WhatsApp share preview, because the preview host is
  not a public production domain. Canonical and sitemap URLs use `PUBLIC_WEB_URL`; set it to the live https domain.
  Not run: Docker Compose and Nginx.

### Storefront search visibility review (19 Dec 2026)

- `frontend/nginx.conf`: removed the `proxy_hide_header` lines from `location /store/` (they hid the API's own CSP
  and security headers) and added a location-level `add_header` so the block no longer inherits the SPA CSP. The
  `/uploads/` block no longer adds `expires 7d`, because the API already sends `Cache-Control`.
- `frontend/vite.config.ts`: dev and preview now share one proxy map, and the storefront prefix is the regex
  `^/store/` so it does not match other paths that start with `/store`.
- `seo.service.ts`: removed unused select fields and the duplicate CTA branch, fixed the empty-banner fallback to
  the logo, renamed the hours list, and removed the repeated description block.
- `usePageMeta`: removed the unused `type` option and the non-canonical fallback; `path` is now required. Reads and
  restores one shared tag list.
- Re-checked: API build, `tests/seo.test.ts` and `tests/openapi.test.ts` pass; frontend `tsc --noEmit` and
  `npm run build` pass. Nginx config is not linted here because the container has no `nginx` binary.

## Plan-expiry hiding and shop QR (20 Dec 2026)

- Request: hide a shop when its plan expires without deleting any data, and add a shareable, downloadable QR code
  for each shop.
- [x] `lib/shopVisibility.ts`: one rule for public shops (approved, not deleted, plan not expired or cancelled; a
  shop with no plan row stays visible). Applied to marketplace discovery, cities, category counts, storefront API,
  clinic directory and page, SEO pages, sitemap, cart lines (including checkout), and new clinic bookings.
- [x] No data is deleted. The owner keeps the dashboard, catalogue and orders. The shop appears again as soon as
  a new plan is active. Expiry and grace notifications and the owner pages now say the shop is hidden.
- [x] `GET /api/v1/owner/shop/qr`: owner-only, resolves the shop from the session and returns the public link
  (`PUBLIC_WEB_URL/store/:slug`), a PNG data URL and an SVG. Added to OpenAPI docs and the frontend types.
- [x] Owner overview: "Shop QR code" card with the QR image, the link, a copy-link button and a "Download QR"
  (PNG) button.
- [x] Tests: `tests/shop-visibility.test.ts` covers the hidden shop (marketplace, storefront, SEO, sitemap,
  cart), data kept, grace visibility, renewal, hidden clinic and booking refusal, and the QR endpoint roles.

### Plan-expiry hiding and shop QR verification (20 Dec 2026)

- API `tsc -p tsconfig.build.json --noEmit` passes; frontend `tsc -b` passes.
- Jest: `tests/shop-visibility.test.ts` and `tests/openapi.test.ts` pass (9 tests). Regression suites
  `marketplace`, `seo`, `storefront`, `clinics`, `orders` and `subscriptions` pass (77 tests).
- Not viewed in a browser: the QR card, the copy and download buttons, and the hidden-shop message on the owner
  pages. Not tested: a real scan of the downloaded QR image.


## Launch features (20 Dec 2026)

- Request: implement suggestions 1, 4, 5, 6, 7, 8 and 9 for the first launch.
- [x] Password reset and email verification: `AccountToken` table and migration, one-time hashed links, `/forgot-password`, `/reset-password`, `/verify-email` pages, resend from the account page. Email sender uses Resend when `EMAIL_PROVIDER=resend` and `RESEND_API_KEY` are set; otherwise it logs the message and link.
- [x] Reviews: one review per delivered and paid order, public shop reviews, shop rating update, owner list and reply (`/dashboard/reviews`).
- [x] Legal pages: Terms, Privacy, Refund Policy and Contact with grievance details, linked in the footer and sitemap.
- [x] Open now / Closed now badge from opening hours in IST on shop cards, storefront and clinic pages, plus a Get directions link.
- [x] Saved delivery addresses on the account page and a saved-address picker at checkout.
- [x] Owner new-order email plus a chime played in the dashboard on `order.new` socket notifications.
- [x] Coupons: owner CRUD (`/dashboard/coupons`), checkout code field, discount on quote and order, used count, one-time use limit; delete switches a coupon off.
- [x] Favourites: save or remove a shop on the storefront and clinic pages, `/favorites` saved list.
- Verified: backend and frontend typecheck, frontend build, `tests/launch-features.test.ts` + `tests/openapi.test.ts` pass (11 tests); auth, orders, subscriptions and marketplace suites pass (62 tests). Not viewed in a browser: the new pages and controls. No real email was sent (console provider); set the email keys on the server to send live mail.

## Owner browser alert on each new order (21 Dec 2026)

- Request: the shop owner must get a browser notification on each order received.
- [x] Open-tab alert: `RealtimeBridge` now calls `showOrderBrowserNotification` for each `order.new` socket notification. It shows a browser system notification through the service worker (or the page Notification API in development) with the order number, total and customer name. Clicking an alert opens `/dashboard/orders/:id`.
- [x] Easy opt-in: `OrderAlertsBanner` above every dashboard page for a shop account asks for notification permission with **Turn on alerts**. It hides once granted or dismissed and tells the owner when the browser has blocked notifications. The notifications page button uses the same helper and now reads **Turn on browser alerts** / **Browser alerts are on**.
- [x] Push plumbing fix: the generated service worker now imports `frontend/public/sw-push.js`, which handles `push` and `notificationclick`. Before this, VAPID web push messages had no worker listener and would not show a notification. Turning alerts on also saves the browser push subscription when VAPID keys are set, and a granted dashboard quietly refreshes it.
- [x] One alert per order: the socket alert and push alert use the same `order-<orderId>` tag, so they replace each other instead of showing twice.
- Verified: frontend `npm run build` passes, backend `tsc -p tsconfig.build.json --noEmit` passes after Prisma generate, `tests/notifications.test.ts` passes (7 tests). In the browser with the production preview: the banner showed for an owner with default permission; **Turn on alerts** granted permission and saved a real FCM push subscription (`POST /push/subscriptions` 201); a customer order produced a system notification "New order · DH-261221-6713 · ₹943.95 from Riya Sharma" with link data to the order; a simulated push through the service worker showed "New order" and a second push for the same order replaced it.
- Not verified in a browser: clicking a system notification (the `notificationclick` focus/open tab handler), the real background FCM delivery when the tab is closed, the denied-permission banner, and mobile browsers.

## Shop and product link previews and share links (22 Dec 2026)

- Request: implement suggestions 1 and 2 for shop sharing (complete server-side link previews and add per-product share links) with no third-party library or paid service.
- [x] Shop preview fixes in `seo.service.ts`: the share image now falls back to the first product image when a shop has no banner or logo, and the JSON-LD always carries an image.
- [x] Product preview pages at `GET /store/:slug/product/:productSlug` for active, non-deleted products of publicly visible shops: title, description, canonical link, Open Graph `product` tags (price, currency, availability), Twitter tags, `Product` JSON-LD with an `Offer` and seller, price block, product image, description, shop delivery and pickup details, and two links: the interactive product page and the shop page. HTML-escaped, own CSP with `script-src 'none'`, `Cache-Control`, and `404` with `X-Robots-Tag: noindex` and a "Product not found" page for hidden shops, inactive or deleted products and unknown slugs.
- [x] `GET /sitemap.xml` also lists active product preview URLs for visible shops; robots rules are unchanged.
- [x] Public endpoint `GET /api/v1/marketplace/shops/:slug/products/:productSlug` returns the shop summary, the product with images and variants, and the published storefront theme. Added to OpenAPI docs and the frontend types.
- [x] Interactive product page at `/product/:shopSlug/:productSlug`: image gallery, price and discount, stock hint, description, options, add to cart, save shop, shop details and a share card (copy link, Share, WhatsApp, Facebook, X, Instagram).
- [x] Storefront product cards now open the product page from the image or title and have a share button. Share logic lives in `frontend/src/lib/share.ts` (share sheet or copy) and `frontend/src/components/share-buttons.tsx`; the owner shop QR card reuses the same social buttons.
- Verified: backend `npm run build` passes; frontend `tsc -b` and `npm run build` pass. Jest: `tests/seo.test.ts`, `tests/marketplace.test.ts` and `tests/openapi.test.ts` pass (22 tests), including new tests for the product preview page, product sitemap URLs, hidden/inactive product 404s and the public product endpoint.
- Not done: a browser check of the product page, product-card share button and owner share card, and a real WhatsApp/X/Facebook preview fetch, because the preview host is not a public production domain. Not run: Docker Compose, Nginx and Netlify deploy.

## Plan first, then the shop goes live (23 Dec 2026)

- Request: a new shop owner must take a subscription plan before the shop becomes visible to customers. Keep the admin approval step. Block adding products and staff until a plan is active.
- [x] Visibility rule in `backend/src/lib/shopVisibility.ts`: `publicShopVisibility` now requires an `ACTIVE` or `PAST_DUE` plan inside its paid period or grace period. A shop without a plan row stays hidden even after admin approval. `isPlanUsable` returns false for a missing plan, so cart, checkout and clinic bookings follow the same rule. Marketplace, cities, category counts, storefront, product page, SEO pages, sitemap and clinic pages all use this rule.
- [x] Admin approval is unchanged. Approving a `PENDING` shop only sets `APPROVED`; the shop becomes public when an active plan also exists.
- [x] Products: `assertProductLimit` in `product.service.ts` returns `403 PLAN_REQUIRED` when the shop has no plan and `403 PLAN_INACTIVE` when the plan has ended. Grace period keeps the plan limits. Editing and deleting existing products still works.
- [x] Staff: `staffService.invite` returns `403 PLAN_REQUIRED` with no plan and `403 PLAN_INACTIVE` after the plan ends. `GET /owner/staff` now also returns `planActive` for the UI.
- [x] Owner UI: the overview shows a warning with a **Choose a plan** link when the plan is missing or ended, and the readiness check uses the effective plan status. The Products page and Staff page replace the add/invite controls with a plan notice and link. The plan page explains that the shop is hidden without a plan. The shop setup page, register plan hint and admin shop detail copy are updated. Plan status in the owner shop API now uses `effectiveStatus` (so `GRACE` shows correctly).
- [x] Seed: the demo clinic `sunrise-clinic` now gets an active monthly plan so it stays listed and bookable.
- [x] Tests: `helpers.ts` adds `seedActiveSubscription` and a `plan` option on `seedShop`; `makeShop` helpers add an active plan for approved shops by default. New tests cover the hidden approved shop with no plan (marketplace, shop visibility, SEO, admin approval), `PLAN_REQUIRED` on products and staff, and the `planActive` staff flag. Existing visibility, SEO, storefront, clinic, product, staff, cart and order tests were updated to give public shops an active plan.
- Verified: backend `npm run build` passes, frontend `npm run typecheck` and `npm run build` pass, `npm run db:seed --workspace backend` exits 0. Full Jest suite passes: 24 suites, 215 tests. Not viewed in a browser: the overview banner, Products and Staff lock notices, plan page warning and register hint. No live payment was made.

## Upload limits, QR poster and setup help (26 Dec 2026)

- Request: cap each uploaded image at 1 MB, allow up to three images per product, replace the plain shop QR download
  with a branded PDF poster that has the shop QR in the middle, and add a call-for-help button for shop owners.
- [x] Uploads: `middleware/upload.ts` caps each file at 1 MB and at three files per request; `lib/errors.ts` shows a
  1 MB message; `product.schema.ts` allows up to three `imageUrls`; `product.service.ts` and the product images route
  enforce three images per product. Frontend `ImageUploader` checks 1 MB and the product form allows three photos.
- [x] QR poster: `GET /api/v1/owner/shop/qr` now returns the link, a PNG preview and a ready-to-print A4 PDF poster
  (`pdf-lib` + `qrcode`) with the DukaanHub brand, shop name, scan steps and the QR in the middle. The owner
  overview card shows a poster preview and a **Download PDF poster** button, plus copy-link and share buttons.
- [x] Setup help: the owner dashboard sidebar has a **Need help setting up?** card with a call button for
  `+91 62048 74825` (`tel:+916204874825`); a phone button is also in the mobile header.
- [x] Docs: README, ARCHITECTURE and DEPLOYMENT-FREE updated for the 1 MB upload cap, three product images and the
  QR poster.
