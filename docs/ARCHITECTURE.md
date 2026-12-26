# Architecture and decisions

## Shape of the system

```
Browser (React SPA + PWA)
    │  /api/v1 (same origin behind Nginx)
    ▼
Express API ── Prisma ── PostgreSQL 16 (+ PostGIS)
    │
    ├── Local disk or MinIO (shop and product images)
    └── Email provider: Resend HTTP API, or console log in development
```

One deployable API and one deployable web app. No microservices. Tenant boundaries are enforced in the API
layer and, where useful, in the database schema.

## Monorepo

`backend` and `frontend` are npm workspaces. The backend is CommonJS TypeScript so Jest and Supertest run
without extra ESM configuration. The frontend is ESM Vite.

## Authentication

- **Access token:** JWT, 15 minutes, signed with `JWT_ACCESS_SECRET`, issuer and audience bound. Kept in memory
  in the browser — never in localStorage.
- **Refresh token:** 48 random bytes, base64url. Only a SHA-256 hash is stored in `RefreshToken`. Sent as an
  httpOnly, SameSite cookie scoped to `/api/v1/auth`. Each refresh rotates the token and marks the old one
  revoked. Reuse of a revoked token revokes every active token for that user.
- **Roles:** stored in `UserRole` (many roles per user). `SHOP_OWNER` accounts also receive `CUSTOMER`.
  Roles in the JWT are informational only; `requireAuth` reloads roles and `isActive` from the database.
- **Password hashing:** bcryptjs, cost 12. Chosen over a native module to keep Docker and CI builds simple.
- **Logout everywhere:** revokes all refresh tokens. Access tokens expire within 15 minutes. Admin suspension
  revokes refresh tokens immediately and `requireAuth` rejects the account at once.
- **Account tokens:** `AccountToken` stores one-time links for email verification (`EMAIL_VERIFY`, valid 24 hours)
  and password reset (`PASSWORD_RESET`, valid 1 hour). Only a SHA-256 hash of the 32-byte random token is stored.
  Issuing a new token deletes the old unused tokens of the same type for that user. Using a token marks it used
  and checks the type and expiry in one update, so a link works once and a reset link cannot verify an email.
- **Password reset:** `POST /auth/forgot-password` always answers `200` with `sent: true` so it does not reveal
  which emails exist. For a real account it emails the link `${PUBLIC_WEB_URL}/reset-password?token=...`.
  `POST /auth/reset-password` sets the new bcrypt hash and revokes every refresh token, which signs the account out
  on all devices. Sessions are not kept.
- **Email verification:** registration issues a verification link and sends it through `emailService.sendSafe`.
  The signed-in account can request a new link with `POST /auth/verify-email/send`. `POST /auth/verify-email`
  marks `User.emailVerifiedAt`. Verification does not block sign-in. The account page shows a banner while the
  address is not verified.

## Email delivery

`backend/src/services/email.service.ts` is the single sender for transactional mail. It takes `{ to, subject, text }`
and is called through `sendSafe`, which swallows errors so a mail failure never fails registration, a password reset
request or checkout.

- `EMAIL_PROVIDER=console` (local default): the message, including any link, is written to the API log at info
  level. This is how local development gets reset and verification links without a provider.
- `EMAIL_PROVIDER=resend`: the service posts to `https://api.resend.com/emails` with `Authorization: Bearer
  RESEND_API_KEY`, `from: EMAIL_FROM` and the text body. A non-2xx response or network error logs
  `email.send_failed` and returns `false`. Mail is sent as plain text, not HTML.
- `config/envRules.ts` refuses to start production with `EMAIL_PROVIDER=resend` and no `RESEND_API_KEY`.
- `SUPPORT_EMAIL` is the address shown on the Contact and legal pages. `PUBLIC_WEB_URL` is used to build the links
  in every email, so it must be the real public https origin in production.
- Resend is the documented option for real users. Resend Free allows 3,000 emails a month and 100 a day,
  with no card. Set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY` and `EMAIL_FROM`; see
  `docs/DEPLOYMENT-FREE.md` section 5 for the domain check steps.
- Resend needs a verified sender domain. The default `EMAIL_FROM` (`onboarding@resend.dev`) only works for tests
  from the Resend account owner to the same address; set `EMAIL_FROM` to an address on your verified domain.

## Reviews and ratings

- **One review per order.** `Review.orderId` is unique. `POST /reviews` accepts an order ID, a rating of 1 to 5 and
  an optional comment. The order must belong to the signed-in customer, must be `DELIVERED` and its payment must be
  `PAID`; otherwise the API returns `400` (or `404` for an order that is not the caller's, `409` for a second
  review).
- **Shop rating.** `reviewService.create` writes the review and recomputes `Shop.ratingAvg` and `Shop.ratingCount`
  from published reviews in the same transaction. The values are recalculated, never incremented, so they cannot
  drift. Each new review writes a `review.create` audit row.
- **Public list.** `GET /reviews/shop/:slug` returns up to 30 published reviews (customer first name, rating,
  comment, owner reply, date) plus the shop rating. It uses `publicShopWhere`, so pending or plan-expired shops
  return `404`. Reviews are not in the public cache list; the route reads fresh rows.
- **Owner side.** `GET /owner/reviews` lists the owned shop's reviews (up to 100).
  `PATCH /owner/reviews/:reviewId/reply` sets or clears `ownerReply` and `ownerReplyAt`; the review is loaded with
  the owner's `shopId`, so another shop's review ID returns `404`. The storefront and the buyer's order page show
  the reply under the review.

## Coupons

- **Owner management.** `/owner/coupons` lets the owner list, create, update and remove coupons for the owned shop.
  Codes are trimmed and stored in upper case and are unique per shop (`@@unique([shopId, code])`). A coupon has a
  type (`PERCENT` or `FLAT`), a value, an optional minimum order amount, an optional maximum number of uses, and
  optional start and end times.
- **Removal is a switch-off.** `DELETE /owner/coupons/:id` sets `isActive = false` instead of deleting the row,
  because past orders reference `Order.couponId`. `usedCount` is kept.
- **Quote.** `GET /orders/checkout-summary?couponCode=...` looks up the code for the cart's shop and applies
  `couponDiscount` to the subtotal. The code is refused with `400` and a clear message when it is unknown, inactive,
  outside its dates, used up or below the minimum order. The discount never exceeds the subtotal and does not
  change tax or delivery fee. The quote returns `discountTotal` and the normalised `couponCode`.
- **Checkout.** `POST /orders` repeats the same check inside `buildCheckout` on the server; the client's quote is
  never trusted. Inside the checkout transaction the coupon is claimed with a conditional `updateMany` that
  requires `isActive` and `usedCount < maxUses` (when a limit is set), then `usedCount` is incremented. If two
  buyers race for the last use, one transaction fails and the order is not created. The order stores `couponId`
  and `discountTotal`; totals are computed from the stored discount.
- **Prices come from the server.** The order keeps the coupon code and discount for display on the order page.

## Saved addresses and favourites

- **Saved addresses.** `/addresses` is signed-in only and always scoped to `req.auth.userId`. A user can keep up
  to 10 addresses. Creating or updating an address as default clears the default flag on the other addresses in
  one transaction; the first address is default automatically. Deleting is a soft delete (`deletedAt`,
  `isDefault = false`); when the default address is removed, the newest remaining address becomes the default.
  The account page manages addresses and checkout shows a picker that fills the delivery fields. The checkout
  order still uses the address fields sent in the order request; the saved address is a convenience copy.
  An address ID from another user returns `404`.
- **Favourites.** `/favorites` is signed-in only. `POST /favorites/:shopId` checks `publicShopWhere` before saving,
  so a hidden, pending or plan-expired shop returns `404`; saving again is idempotent (upsert). `GET /favorites`
  joins the shop and drops rows whose shop is no longer public, so a shop that expires or is suspended disappears
  from the list without deleting the row. `DELETE /favorites/:shopId` removes the row.
- **UI.** `FavoriteButton` appears on storefront and clinic pages and hides itself for guests. `/favorites` lists
  saved shops.

## Order alerts for the owner

- **In-app notification and push.** Checkout already calls `notificationService.notify` with type `order.new` for
  the shop owner and accepted staff. That writes `Notification` rows, emits `notification` to the user socket
  rooms and sends browser push when VAPID keys are set.
- **Browser notification.** `frontend/src/lib/browser-alerts.ts` asks the browser for notification permission from
  a button click, registers a `PushSubscription` when the server has VAPID keys, and shows a system notification
  with `registration.showNotification` (or `new Notification` in development, where the worker is off).
  `RealtimeBridge` calls it for each socket `notification` with `type === 'order.new'`, beside the chime and
  toast. The alert has `tag: order-<orderId>` and opens `/dashboard/orders/<orderId>` on click.
- **Turning alerts on.** `OrderAlertsBanner` sits above every page of `DashboardLayout` for a shop account. When
  permission is `default` it shows "Turn on alerts"; when `denied` it explains how to allow notifications in the
  browser settings. It hides after permission is granted or the owner dismisses it. The notifications page button
  uses the same helper. With permission already granted, the dashboard quietly refreshes the push subscription.
- **Background push.** The generated service worker imports `frontend/public/sw-push.js`, which listens for
  `push` and shows a notification with the same tag, so the open-tab alert and the push copy of one order replace
  each other. `notificationclick` focuses an open tab and opens the order link, or opens a new tab. Without VAPID
  keys the open-tab alert still works; the push subscription step is skipped.
- **Sound.** `frontend/src/lib/sound.ts` builds a short two-tone chime with the Web Audio API, so no audio file is
  downloaded. `RealtimeBridge` in `App.tsx` plays it when a socket `notification` arrives with `type ===
  'order.new'`. Browsers only allow audio after the user has interacted with the page; the dashboard is used after
  sign-in, so the context can start. There is no settings toggle; sound is on for signed-in dashboard tabs.
- **Email.** After the order row is created, `orderService.checkout` loads the shop owner's email and sends a plain
  text message through `emailService.sendSafe` with the order number, total, item count and a link to
  `${PUBLIC_WEB_URL}/dashboard/orders/:id`. With the console provider the message only goes to the log. The email
  is fire-and-forget: a failure never cancels or rolls back the order.

## Multi-tenant access

`shopService.getAccessibleShop(userId)` resolves the shop a person may work in: the shop they own, or a shop
where they have an `isActive` staff row with `acceptedAt` set. `requireShopRole` then checks the staff role. An
invite that is not accepted opens nothing.

`shopService.requireShopAccess(userId, roles, shopId)` is the entry point for explicit shop-ID reads:

1. Load the shop by ID and reject deleted shops (404).
2. Allow super admins.
3. Allow the owner.
4. Allow an active `Staff` row for that shop (403 otherwise).

Routes that write shop data must call this (or a service that calls it) before any write. Every query for
shop-owned records filters by the resolved `shopId`, never by a request body value. Owner collections (products,
categories) resolve the shop from the signed-in owner, so there is no client-supplied shop ID to tamper with.
Admin routes use `requireAdmin` and are the only place that changes shop status.

PostgreSQL Row-Level Security is a planned defence-in-depth layer once the tenant query layer is centralised
(Phase 8). Application-level checks are explicit and testable today.

## Data model

The full schema for all phases lives in `backend/prisma/schema.prisma`:

- Identity: `User`, `UserRole`, `RefreshToken`, `AccountToken`
- Tenancy and shops: `Shop`, `ShopCategory`, `ShopCategoryMapping`, `Staff`
- Billing: `SubscriptionPlan`, `ShopSubscription`, `SubscriptionPayment`
- Storefront: `ShopTheme`, `ShopThemeRevision`, `ShopBanner`
- Catalog: `Product`, `ProductCategory`, `ProductImage`, `ProductVariant`
- Commerce: `Cart`, `CartItem`, `Order`, `OrderItem`, `OrderStatusHistory`, `Payment`, `Delivery`, `Coupon`
- Customer: `CustomerAddress`, `FavoriteShop`, `Review`
- Platform: `Notification`, `AuditLog`

Design choices:

- **Order item snapshots.** `OrderItem` copies product name, price, tax and quantity. Catalog edits never change
  history.
- **Separate order, payment and delivery statuses.** `OrderStatus`, `PaymentStatus` and `DeliveryStatus` are
  independent enums so a delivered order can still be awaiting payment verification.
- **Soft deletion** on `User`, `Shop`, `Product`, `CustomerAddress` via `deletedAt`; queries filter it.
- **Theme as data.** `ShopTheme.config` is validated JSON rendered by predefined components. No HTML/JS from
  owners. Revisions are kept in `ShopThemeRevision` for publish/undo.
- **Money** uses `Decimal(10,2)` in PostgreSQL, converted to numbers only at the API boundary.
- **Subscription** is one row per shop (`shopId @unique`) with plan, cycle, period and the latest verified payment.
  Each payment attempt is its own `SubscriptionPayment` row with method (`RAZORPAY` or legacy `MANUAL`), status,
  Razorpay ids, reviewer and the paid
  period it bought.
- **Analytics indexes:** `Order(shopId, paymentStatus, placedAt)` for paid sales and top products, and
  `Order(shopId, placedAt)` for orders by status and customer insights.

## Location and maps

`Shop.latitude` / `longitude` are `Decimal(10,7)` so local development works on plain PostgreSQL. The optional
`prisma/sql/001_postgis.sql` migration:

- adds `Shop."location" geography(Point,4326)`,
- keeps it in sync with a trigger,
- adds a GiST index.

Nearby-shop search uses `ST_Distance` on the geography column when PostGIS is present. `lib/geo.ts` checks once
per process for the extension and the `location` column, then returns distance in kilometres per shop. Without
PostGIS the same service computes Haversine distance on `latitude`/`longitude`. Both paths apply the radius and
distance ordering; the API reports `meta.mode` as `postgis` or `coordinates`.

Discovery filters (search, category, city, status) stay in Prisma so they cannot drift between the two distance
paths. Distance is then added for the filtered candidate set. This is correct for the current catalogue size;
when shop counts grow, the filters move into one SQL query that can use the GiST index directly.

Maps are planned with Leaflet and a self-hosted or policy-compliant OSM tile source. The current storefront and
discovery screens do not embed a map.

## Marketplace and storefronts

- **Public reads:** `/marketplace/shops`, `/marketplace/shops/:slug` and `/marketplace/cities` read only shops with
  `status = APPROVED` and `deletedAt = null`. Storefront products must be `isActive`, not deleted and scoped to
  the shop resolved from the slug.
- **Storefront theme:** `ShopTheme.config` is the owner's working draft. Published snapshots live in
  `ShopThemeRevision`, one row per publish with an increasing `revision` per shop. The public storefront serves the
  newest revision, or the default theme when none exists. Saving a draft can never change the live storefront.
- **Theme safety:** the config is a strict Zod object of presets (accent, font, layout, hero text/image,
  announcement, section toggles, column count). Owners cannot send HTML, CSS or scripts. The renderer maps presets
  to CSS variables.
- **Studio routes:** `/owner/storefront` and `/owner/storefront/publish` use `requireShopOwner` and resolve the
  shop from `req.auth.userId`. No shop ID is accepted from the client.
- **Search engine visibility.** Approved shops and clinics also have a server-rendered page at `/store/:slug`,
  built by `seo.service.ts` without running JavaScript. It returns complete HTML with the shop name, description,
  address, phone, opening hours, categories and up to 60 active products with prices. The head has a title, meta
  description, canonical link, Open Graph and Twitter tags for WhatsApp and social previews, and a JSON-LD block
  (`Store` for shops, `MedicalClinic` for clinics, with address, geo, opening hours, rating and product offers).
  The share image uses the banner, then the logo, then the first product image, then the DukaanHub icon. Every
  database value is HTML-escaped; the JSON-LD escapes `<`; the response uses its own CSP with `script-src 'none'`.
  The canonical URL is always `/store/:slug` (from `PUBLIC_WEB_URL`). Only shops with `status = APPROVED`,
  `deletedAt = null` and a usable plan resolve; anything else gets `404` with `X-Robots-Tag: noindex`.
- **Product link previews.** `seo.service.ts` also renders `/store/:slug/product/:productSlug` for one active,
  non-deleted product of a publicly visible shop. The page has a title, description, canonical link, Open Graph
  `product` tags (price, currency, availability), Twitter `summary_large_image` tags, `Product` JSON-LD with an
  `Offer` and seller, a price block, the product image, a short description, shop delivery and pickup details and
  two buttons: open the interactive product page at `/product/:shopSlug/:productSlug`, or visit the shop. The same
  escape, CSP and `noindex` 404 rules as the shop page apply. The public JSON endpoint is
  `GET /api/v1/marketplace/shops/:slug/products/:productSlug`, which returns the shop summary, the product with
  its images and variants, and the published storefront theme. Inactive or deleted products, hidden shops and
  wrong shop/product pairs return `404`.
- **Sitemap and robots.** `GET /sitemap.xml` lists the home page, `/marketplace`, `/clinics`, one `/store/:slug`
  URL per approved shop and one `/store/:slug/product/:productSlug` URL per active product of a visible shop,
  with `lastmod` times. `GET /robots.txt` allows public pages, blocks the signed-in areas (`/dashboard`,
  `/admin`, `/orders`, `/cart`, `/account`, `/api/`, and so on) and points to the sitemap. Both are built from
  `PUBLIC_WEB_URL`.
- **Serving the SEO routes.** The backend serves `/store/...`, `/sitemap.xml` and `/robots.txt` at its root.
  `frontend/nginx.conf` proxies those three paths to the API before the SPA fallback and passes the API's own CSP
  and security headers through; the Vite dev and preview proxies do the same, and the PWA service worker's
  `navigateFallbackDenylist` excludes them so the app shell never replaces the server page.
- **Client-side meta.** `frontend/src/lib/seo.ts` (`usePageMeta`) sets the title, description, canonical link and
  Open Graph/Twitter tags on the home, marketplace, clinics, storefront, clinic and product pages, and restores
  the previous values when the page closes. Storefront, clinic and product pages use the `/store/...` preview
  URL as the canonical URL so the crawlable page and the interactive page do not compete in search results.
- **Share links.** `frontend/src/lib/share.ts` opens the browser share sheet when it exists and copies the link
  otherwise. Product cards on the storefront have a share button; the product page and the owner shop QR card
  share a `SocialShareLinks` component with WhatsApp, Facebook, X and Instagram. Instagram has no share URL, so
  that button copies the link and opens Instagram. Shared shop links use `/store/:slug`; shared product links use
  `/store/:slug/product/:productSlug`, so WhatsApp and social apps read the server-rendered preview tags without
  running JavaScript. The interactive pages stay at `/shop/:slug` and `/product/:shopSlug/:productSlug`. No new
  package or paid service is used.

## Cart, checkout and orders

- **One shop per cart.** `Cart.shopId` is set by the first item and cleared when the cart empties. Adding a product
  from another shop returns `409` instead of silently splitting the order. Cart routes always use
  `req.auth.userId`; no cart or shop ID is read from the client.
- **Prices come from the database.** The cart, the checkout quote and the order all read the current product price,
  tax percent and shop delivery fee. The client only sends a product ID and a quantity.
- **Checkout is one transaction.** `buildCheckout` loads the cart with its products and shops, refuses unavailable
  lines, checks stock and the minimum order, then `order.service.checkout` runs a Prisma transaction that:
  1. decrements stock with `updateMany` guarded by `stockQuantity >= quantity` (a race loses instead of overselling),
  2. creates the `Order` with item snapshots, the first `OrderStatusHistory` row, an `UNPAID` `Payment` row and a
     `Delivery` row for delivery orders,
  3. deletes the cart items and resets `Cart.shopId`.
- **Status flow.** `transitions` in `order.service.ts` is the single source of truth: `PENDING` can be accepted,
  rejected or cancelled; accepted and preparing orders go to ready-for-pickup or out-for-delivery according to the
  delivery method; those go to delivered or cancelled. Terminal states cannot change. `frontend/src/lib/orders.ts`
  mirrors the list for button labels only; the API rejects invalid moves.
- **Stock is restored once.** Rejecting or cancelling an order increments stock for products that still track
  inventory, inside the same transaction as the status change. Terminal states have no outgoing moves, so a second
  restore cannot happen.
- **Payments are manual.** Customers pay the shop UPI directly. `Payment` stores the amount, UPI reference, proof
  URL and the verifier. The QR payload is built per request as
  `upi://pay?pa=<upiId>&pn=<name>&am=<total>&cu=INR&tn=<orderNumber>` and rendered with `qrcode` as a data URL, so
  no third-party QR service is called and nothing extra is stored. An owner can also upload their own UPI QR image in
  the shop profile (`Shop.upiQrUrl`, stored by the same upload service as the logo). When set, customers see that
  image on unpaid orders and on the public storefront instead of the generated QR. A shop with only a QR image and
  no UPI ID still shows payment details.
- **Payment checks.** A customer may upload a proof only for their own order, only while the payment is `UNPAID`
  or `REJECTED`, and only for an open order. The owner resolves the order through their own shop, so a foreign
  order ID is a 404. Verification sets `Payment.status = PAID` and `Order.paymentStatus = PAID`; rejection requires
  a reason and lets the customer upload again.
- **Isolation tests.** `backend/tests/orders.test.ts` covers cross-customer order reads, cancels and proof uploads,
  cross-shop owner reads, status changes and payment checks, injected `shopId`/`customerId`, role blocks and the
  unauthenticated cases.

## Staff, deliveries and live updates

- **Staff lifecycle.** An owner invites an existing account by email. The `Staff` row starts with
  `acceptedAt = null` and the invitee also gets the `STAFF` role so they can open their invite list. Access to
  shop data starts only after they accept. Deactivating or declining removes the role when no active membership
  remains. Invites need an active plan (`PLAN_REQUIRED` without one, `PLAN_INACTIVE` after it ends), and the
  plan's `staffLimit` is checked while the subscription is active or in grace.
- **Role scopes.** `MANAGER` may work on orders, payments and deliveries; `ORDER_MANAGER` on orders and payments;
  `DELIVERY` only on the deliveries assigned to them. Product, storefront and staff management stay owner-only.
- **Delivery assignment.** `Delivery` rows are created at checkout for delivery orders. `assign` stores a staff row
  or an outside rider name and phone, and moves `PENDING` to `ASSIGNED`. Status changes sync the order:
  `OUT_FOR_DELIVERY` moves the order too, and `DELIVERED` requires the order to be out for delivery first. A
  delivery rider can read and update only rows where `assigneeStaffId` is their staff row.
- **Notifications.** `notificationService.notify` writes one row per recipient, then emits `notification` to each
  user room and sends browser push when VAPID keys exist. Order, payment, staff and delivery services call it
  instead of writing `Notification` rows directly.
- **Sockets.** Socket.IO shares the HTTP server. The handshake requires a valid access token and reloads the
  account, then the socket joins `user:<id>` plus `shop:<id>` for owned shops and accepted staff shops. Rooms are
  never named by the client. Live events only refresh lists; every read still goes through the API.
- **Browser push.** `PushSubscription` holds the endpoint and keys per user and browser. A 404 or 410 from the push
  service deletes the stale row. Without keys, `/push/public-key` reports `enabled: false` and the browser skips
  the subscription step; sockets, browser alerts on an open dashboard and the in-app centre continue to work.
  Push needs HTTPS (or localhost) and an owner who has turned on browser alerts.

## Plans and billing

- **Plans.** The seed publishes two fixed-cycle plans: Monthly (₹299 per month) and Yearly (₹3,000 for one
  year). Both have the same features and limits: unlimited products and up to 10 staff accounts. Each
  `SubscriptionPlan` row has a `billingCycle` (`MONTHLY` or `YEARLY`) and its price for that cycle. The server
  takes the cycle from the plan and ignores `billingCycle` in the request body, so the amount and the 1-month or
  12-month period always follow the plan. The seed moves rows on retired plans to the Monthly plan and deletes
  the old Starter, Business and Enterprise plans.
- **Razorpay plan payments (UPI only).** An owner picks a plan on `/dashboard/subscription` and the server calls
  `POST https://api.razorpay.com/v1/orders` with HTTP Basic auth (`RAZORPAY_KEY_ID`:`RAZORPAY_KEY_SECRET`). The
  amount comes from the plan row in paise, never from the browser. A `SubscriptionPayment` row (method `RAZORPAY`,
  status `PENDING`, `gatewayOrderId`) is stored first; `receipt` and `notes` carry its id and the shop id. If
  Razorpay rejects the call, the empty row is deleted and the API returns `502 PAYMENT_GATEWAY_ERROR`. Without the
  two keys the endpoint returns `503 PAYMENT_GATEWAY_NOT_CONFIGURED` and the plan page shows a setup note.
- **Checkout and verification.** The browser loads Razorpay Checkout on demand. Checkout is configured for UPI
  only (one UPI block, default blocks hidden, card/netbanking/wallet/EMI/pay-later switched off). On success the
  browser sends `razorpayOrderId`, `razorpayPaymentId` and `razorpaySignature` to
  `POST /owner/subscription/razorpay/verify`. The server looks up the payment in the signed-in owner's shop, checks
  the HMAC SHA256 signature over `<stored order id>|<payment id>` with the key secret, then fetches the payment
  from Razorpay (`GET /payments/:id`) and checks the order id, amount in paise and currency. An `authorized`
  payment is captured first. Only then is the plan activated. Error messages never include Razorpay internals.
- **Webhook.** `POST /api/v1/subscription/razorpay/webhook` receives Razorpay events. The `X-Razorpay-Signature`
  header is checked as HMAC SHA256 of the raw request body with `RAZORPAY_WEBHOOK_SECRET` (`express.json` keeps the
  raw buffer). `payment.captured` and `order.paid` are handled; the payment is matched by `gatewayOrderId` and the
  amount is checked against the stored row before activation. Subscribing to both events in the Razorpay
  Dashboard is recommended; the webhook confirms a payment even if the browser closes after paying.
- **Activation.** Verification and the webhook share one function. It claims the row with a conditional update
  (`PENDING`/`CANCELLED` → `APPROVED`, setting `gatewayPaymentId`, `reviewedAt` and the paid period), then upserts
  `ShopSubscription` to `ACTIVE`. Activation is idempotent: a repeated verify or webhook delivery returns the same
  row and does not extend the plan again. The paid period is one month for the Monthly plan and twelve months for
  the Yearly plan. A renewal during an active or grace period starts at the current end date; otherwise it starts
  now. Each activation notifies the owner and writes an `AuditLog` row.
- **Legacy manual payments.** `SubscriptionPayment.method = MANUAL` rows from the earlier manual UPI flow can
  still be approved or rejected from `/admin/subscriptions` by an admin. No new manual plan payments can be
  created. Approve/reject on a `RAZORPAY` row returns `409`. A pending legacy manual payment blocks a new Razorpay
  order until it is reviewed.
- **Periods.** `endsAt` is the end of the paid period. `graceEndsAt` is `endsAt` plus `SUBSCRIPTION_GRACE_DAYS`
  (default 7). `effectiveStatus` reports `ACTIVE` until `endsAt`, `GRACE` until `graceEndsAt`, then `EXPIRED`.
- **Sweep.** `subscriptionService.sweep` moves stored rows: `ACTIVE` → `PAST_DUE` at the paid end date (grace
  notice), `PAST_DUE` → `EXPIRED` at the grace end (expiry notice). It runs every 10 minutes from `index.ts` and
  lazily on subscription reads and admin shop detail. Each notice is sent once.
- **Limits.** `planAccess` returns the usable limits for `ACTIVE` and `GRACE`. Expired, cancelled or pending plans
  have no usable limits. New products and staff invites get `403 PLAN_INACTIVE` for a plan that has ended and
  `403 PLAN_REQUIRED` when the shop has no plan yet. A grace-period plan keeps its limits.
- **Visibility and expiry.** `lib/shopVisibility.ts` holds one rule for public shops: approved, not deleted, and
  the plan is `ACTIVE` or `PAST_DUE` with the end date or grace end still in the future. A shop without a plan
  stays hidden even after approval, so the owner must take a plan before the shop goes live. An expired or
  cancelled plan hides the shop from marketplace discovery, cities, category counts, the storefront API, clinic
  directory and pages, SEO pages, sitemap, cart and checkout, and new clinic bookings. Nothing is
  deleted; the owner keeps the dashboard, products, orders and data, and the shop shows again when a new plan
  becomes active. The expiry notice tells the owner the shop is hidden.
- **Shop QR poster.** `GET /api/v1/owner/shop/qr` resolves the shop from the session owner and returns the public
  share link (`PUBLIC_WEB_URL/store/:slug`), a PNG data URL and a branded A4 PDF poster. The PDF is built with
  `pdf-lib` from one fixed DukaanHub template; only the shop name, city, link and `qrcode` image change per shop.
  The QR sits in the middle of the poster, with the DukaanHub brand, scan steps and a short brand message. The
  owner overview card shows a poster preview with a copy-link button, a PDF download and share buttons (Share
  sheet, WhatsApp, Facebook, X, and Instagram by copying the link).
- **Admin shop management.** `/admin/shops` lists shops with status filters. `/admin/shops/:shopId` shows owner,
  counts, plan, recent payments and lets an admin set `isFeatured` and `isVerified` (audited). Status changes
  (approve, reject, suspend) stay on `PATCH /admin/shops/:shopId/status`.

## Analytics and customer insights

- **Definitions.** Paid sales count orders with `paymentStatus = PAID` that are not `CANCELLED` or `REJECTED`.
  Orders placed, orders by status and pending payment totals include unpaid orders. Customers are counted from
  non-cancelled orders; spend counts paid orders only.
- **Window.** A window of N days covers today and the N-1 days before it, in UTC. The previous window has the same
  length and ends where the current one starts. Change percent is `null` when the previous window has no sales.
- **Owner routes.** `/owner/analytics/overview`, `/sales`, `/products` and `/customers` are owner-only
  (`requireShopOwner`). The service resolves the shop with `shopService.getOwnedShop(userId)`; no shop or date
  input comes from the client except `days` (1–365) and `limit` (1–50).
- **Customer insights.** `totalCustomers` covers all buyers of the shop. `newCustomers` counts those whose first
  order falls in the window. `repeatCustomers` have two or more non-cancelled orders. A customer is lapsed when
  their last order is more than 60 days old. Top and lapsed lists are sorted by paid spend.
- **Top products** use `OrderItem` snapshots grouped by product and name, so deleted or renamed products still
  show what was sold.
- **Admin analytics.** `/admin/analytics/overview` is global behind `requireAdmin`: marketplace paid sales, plan
  revenue from approved `SubscriptionPayment` rows, new users and shops, top five shops by paid sales and active
  plan mix. The admin overview page renders it below the existing cards.
- **Frontend.** `/dashboard/analytics` shows stat cards, a CSS bar chart of daily paid sales, top products, orders
  by status and customer insights. It uses no chart library.

## Clinics and appointments

- **Clinic is a shop kind.** `Shop.kind` is `SHOP` (default) or `CLINIC`. A clinic keeps the same approval, slug,
  subscription, staff and upload paths as a shop. It has no products or orders and it cannot be converted from an
  existing shop: one owner account owns one shop or one clinic. `POST /clinics` registers the clinic as `PENDING`
  and creates its `ClinicProfile` in the same write.
- **Clinic profile.** `ClinicProfile` (one per clinic shop) holds the doctor name, qualification, specialty,
  registration number, bio, consultation fee, default slot length and `isAcceptingBookings`. Patients see it on
  `/clinics/:slug` after an admin approves the clinic.
- **Slots.** `ClinicSlot` is a bookable window with `status` `OPEN`, `BOOKED` or `BLOCKED` and a unique
  `(shopId, startsAt)` key. Owners and accepted managers can add one slot, generate slots for a date range and
  chosen weekdays on the clinic clock (`timezoneOffsetMinutes` east of UTC), block or unblock a slot, and delete a
  slot that has no booking history. Overlapping slots for the same clinic are refused with `409`. A booked slot
  cannot be blocked or deleted.
- **Booking.** `Booking` stores the patient, name and phone snapshot, reason, doctor and fee snapshot, start and end
  times, and `status`: `PENDING` → `CONFIRMED` → `COMPLETED`, plus `CANCELLED`, `REJECTED` and `NO_SHOW`. Only the
  clinic owner or an accepted `MANAGER` moves a booking (cancel and reject need a reason). Cancel, reject or a
  patient cancel sets the slot back to `OPEN`; completed and no-show bookings keep the slot closed. A reopened
  slot can be booked again; the old booking rows stay on the slot as history.
- **One patient per slot.** `createBooking` claims the slot inside a transaction with a conditional update
  (`where id, status = OPEN`). Two patients racing for one slot cannot both win: the loser gets `409`. A booking
  also requires an approved clinic, `isAcceptingBookings = true`, and a start time in the future.
- **Public reads.** `GET /clinics` lists only approved clinics with `clinicProfile` and supports text, specialty
  and city filters. `GET /clinics/:slug` returns the profile plus `OPEN` slots in the next 1–30 days (default 14).
  Pending, rejected and suspended clinics return `404`.
- **Patient scope.** `/bookings` always uses `req.auth.userId` as the patient. A booking ID from another patient
  returns `404`. A patient may cancel only a `PENDING` or `CONFIRMED` booking before its start time.
- **Notifications and audit.** New requests notify the clinic owner and accepted staff (`booking.new`); status
  changes notify the patient (`booking.confirmed`, `booking.completed`, and so on); a patient cancel notifies the
  clinic. All clinic and booking actions write an `AuditLog` row and emit `booking:update` to the clinic room.
- **Tests.** `backend/tests/clinics.test.ts` covers registration, approval visibility, profile and slot
  management, slot generation on weekdays with a time zone, double-booking refusal, past/blocked/paused bookings,
  the status flow and cross-tenant clinic checks. The tenant-isolation matrix also walks the new private routes.

## Uploads and shop lifecycle

- **Shop status:** a new shop starts `PENDING` and is hidden from customers until a super admin approves it. The
  owner can register the shop without paying. Approval alone does not make it public: an active subscription
  plan is also required (see `publicShopVisibility`). Rejection requires a reason. Each status change writes a
  `Notification` for the owner and an `AuditLog` row.
- **One shop per owner:** a second `POST /shops` returns `409`. Slugs come from the name, skip reserved words and
  get a suffix on collision.
- **Uploads:** Multer memory storage with a 1 MB limit. A product can hold up to three images. `lib/image.ts` checks magic bytes for JPEG, PNG and WebP;
  SVG and other types are rejected. Files go to `UPLOAD_DIR` (served at `/uploads`), to MinIO when
  `STORAGE_DRIVER=minio`, or to a public Supabase Storage bucket when `STORAGE_DRIVER=supabase`
  (free hosting, see [DEPLOYMENT-FREE.md](DEPLOYMENT-FREE.md)). Only the resulting URL is stored in
  PostgreSQL.
- **Product and staff gating:** adding a product or inviting staff needs an active plan. No plan returns
  `403 PLAN_REQUIRED`; an ended plan returns `403 PLAN_INACTIVE`. The plan's `productLimit` and `staffLimit` are
  enforced while the subscription is `ACTIVE` or in its grace period.
- **Deletes:** products use a soft delete (`deletedAt`, `isActive = false`) so order snapshots stay valid.

## API conventions

- Versioned prefix `/api/v1`.
- Envelope: `{ success, data, meta? }` or `{ success: false, error: { code, message, details? } }`.
- Validation with Zod on body, query and params; parsed values replace raw input.
- Central error handler maps `AppError`, `ZodError` and Prisma errors to stable codes. Unknown errors log with a
  request ID and return a generic message.
- Controllers stay thin; business logic lives in services.
- `requestId` is echoed in `x-request-id` and included in logs.
- Caching: signed-in responses (`requireAuth`, and `optionalAuth` when a user is found) set
  `Cache-Control: private, no-store`; auth routes set `no-store`; public catalogue reads use `publicCache(seconds)`
  (plans 300 s, marketplace categories and cities 60 s, shops and storefronts 30 s).
- Responses are gzip compressed (`compression`) above the default 1 kB threshold when the client accepts it.
- **OpenAPI docs.** `routes/v1/index.ts` exports `apiRouteMounts`; the v1 router mounts that list and
  `docs/openapi.ts` walks the same routers (`router.stack` → `layer.route`) to build the spec. Each operation
  needs an entry in `ROUTE_DOCS` (tag, summary, access); a missing entry fails the coverage test. The spec is
  served at `/api/docs/openapi.json` and the self-hosted Swagger UI at `/api/docs` when `env.apiDocsEnabled`
  (`API_DOCS_ENABLED`, default `NODE_ENV !== 'production'`).
- **Hardening.** Helmet runs first on every request with its default CSP (the docs route replaces the CSP header
  with a policy that allows the Swagger UI inline script). `express.json` is capped at 1 MB; `entity.too.large`
  maps to `413 PAYLOAD_TOO_LARGE` and `entity.parse.failed` to `400 BAD_JSON`. `config/envRules.ts` holds the
  pure production checks (cookie secure, CORS origins, placeholder JWT secret, half-set VAPID keys); `env.ts`
  exits on any issue. Both Nginx configs add CSP and `Permissions-Policy` headers.

## Frontend

- **Zustand** holds the signed-in user and in-memory access token; boot restores the session from the refresh
  cookie.
- **TanStack Query** handles server state. The API client retries one time after refreshing an expired access
  token and emits an "unauthorized" event when refresh fails.
- **React Router** layouts map to the four product areas: public marketplace, customer account, owner dashboard,
  admin console. `RequireAuth` is a UX guard; the API enforces the same roles.
- **Design system:** shadcn-style primitives in `components/ui` with CSS-variable tokens, teal primary and warm
  neutral surfaces.
- **PWA:** `vite-plugin-pwa` with `registerType: 'prompt'` and no injected register script. `PwaUpdates`
  registers the worker with `useRegisterSW`, shows an offline-ready notice and a “new version is ready” bar that
  calls `updateServiceWorker(true)`, and checks for a new worker every hour. The manifest has an id, language,
  categories, display override, shortcuts, three icons (one maskable) and Apple meta tags. Workbox precaches the
  shell and all JS/CSS chunks, caches images cache-first for 7 days, and keeps `/api`, `/socket.io` and `/uploads`
  out of the navigation fallback; `/api` is network-only. `InstallPrompt` shows an install bar on
  `beforeinstallprompt` unless the app runs standalone or the bar was dismissed. When the browser is offline, a
  sticky bar appears and the open page stays on screen; React Query serves what it already has.
- **Performance:** `App.tsx` uses `React.lazy` for every page except home, login, register and the not-found and
  offline pages. Vite splits long-lived chunks for react, router, query, icons and other vendor code. Source maps
  are `hidden`. `lib/socket.ts` imports `socket.io-client` on demand, so guests do not download it, and a
  generation counter drops a socket that finishes loading after a disconnect.
- **Launch pages and helpers:** `/forgot-password`, `/reset-password`, `/verify-email`; `/terms`, `/privacy`,
  `/refund-policy`, `/contact`; `/favorites`; owner pages `/dashboard/coupons` and `/dashboard/reviews`. The
  helpers are `lib/shop-hours.ts` (open/closed status in Asia/Kolkata time and Google Maps directions links),
  `lib/sound.ts` (order chime) and `components/favorite-button.tsx`. Checkout shows the coupon field and saved
  address picker; the order page shows a review form when the order is delivered and paid.

## Tenant isolation rules

- The shop for owner routes comes from the session (`getOwnedShop`) or, for `/owner/shops/:shopId`, from
  `requireShopAccess`, which accepts the owner, an `isActive` staff row with `acceptedAt` set, or an admin.
- Shop-scoped rows (products, categories, orders, payments, deliveries, staff) are always loaded with the
  resolved `shopId` in the `where` clause, so another shop's ID returns `404`, not `403`.
- `listOwnedShops` (`/owner/context`) returns only accepted, active staff shops; a pending invite grants nothing
  until `POST /staff/invites/:staffId/accept`.
- Staff role checks (`MANAGER`, `ORDER_MANAGER`, `DELIVERY`) happen in the service via `requireShopRole`.
- Clinic routes resolve the clinic from the session (`requireClinicTeam` / `requireOwnedClinic`) and require
  `Shop.kind = CLINIC`. Slots and bookings are always loaded with that `shopId` in the `where` clause, so another
  clinic's IDs return `404`. Only the clinic owner edits the profile; accepted managers handle slots and bookings.
  A patient booking query always includes `patientId = req.auth.userId`.
- `tests/tenant-isolation-matrix.test.ts` walks the mounted routers and checks unauthenticated access (`401`),
  customer access to owner/admin routes (`403`), owner access to admin routes (`403`), unknown IDs on owner routes
  (4xx, never 2xx/5xx), cross-tenant product/category/order/payment/delivery/staff attempts, and pending invites.

## Not built yet

All phases 1–9 are live, including clinic profiles, time slots and patient bookings, plus the launch features:
email verification and password reset, reviews, coupons, saved addresses, favourites, open/closed badges,
directions links, legal pages, and the owner new-order email and sound. Subscription plan payments use Razorpay
Checkout with UPI only. Shop order payments and clinic consultation fees stay manual UPI: customers pay the shop
or clinic directly, and no gateway is used for them. Real email delivery needs the operator to set
`EMAIL_PROVIDER=resend` with a Resend API key and a verified sender address; otherwise mail is only logged.
Docker Compose, Nginx and PostGIS have not been run in this build environment; see the verification notes in
`docs/PHASES.md`.
