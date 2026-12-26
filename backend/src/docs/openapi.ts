import { apiRouteMounts } from '../routes/v1';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type MountedRoute = { method: Method; expressPath: string; path: string; params: string[] };

type Access =
  | 'public'
  | 'optional'
  | 'signed-in'
  | 'customer'
  | 'owner'
  | 'owner-account'
  | 'owner-staff'
  | 'admin'
  | 'invitee';

type RouteDoc = {
  tag: string;
  summary: string;
  access: Access;
};

const TAG_DESCRIPTIONS: Record<string, string> = {
  Health: 'Service liveness check.',
  Auth: 'Registration, sign-in, refresh tokens and the current profile.',
  Shops: 'Shop registration for shop owners.',
  Addresses: 'Saved delivery addresses of the signed-in user.',
  Favorites: 'Shops saved by the signed-in user.',
  Reviews: 'Customer reviews of shops.',
  Clinics: 'Public clinic directory, clinic pages and clinic registration.',
  Salons: 'Public salon directory, salon pages, salon registration and salon services.',
  Bookings: 'Patient appointment reservations.',
  Marketplace: 'Public shop discovery, categories and storefronts.',
  Subscription: 'Public plan list and the Razorpay plan payment webhook.',
  Cart: 'The signed-in customer cart.',
  Orders: 'Customer checkout, orders and payment proof.',
  Owner: 'Shop dashboard: shop profile, storefront, orders, staff, deliveries, plan, analytics and catalogue.',
  Notifications: 'In-app notification centre.',
  Push: 'Optional browser push subscriptions.',
  Staff: 'Staff invites for the signed-in person.',
  Admin: 'Super admin console. Every admin action is audited.',
};

const ACCESS_LABEL: Record<Access, string> = {
  public: 'Public',
  optional: 'Public; a bearer token adds personal data where supported',
  'signed-in': 'Signed in',
  customer: 'Customer (shop owners and admins may also buy)',
  owner: 'Shop owner (super admin passes the gate, then needs a shop)',
  'owner-account': 'Signed-in shop-owner account (one shop or clinic per owner)',
  'owner-staff': 'Shop owner or accepted staff member; the service checks the staff role',
  admin: 'Super admin only',
  invitee: 'Signed in account that holds the invite',
};

/**
 * One entry per operation: tag, summary and who may call it.
 * The coverage test fails when a mounted route is missing here.
 */
const ROUTE_DOCS: Record<string, RouteDoc> = {
  'GET /api/v1/health': { tag: 'Health', summary: 'Liveness check', access: 'public' },

  // Auth
  'POST /api/v1/auth/register': { tag: 'Auth', summary: 'Create a customer or shop-owner account', access: 'public' },
  'POST /api/v1/auth/login': { tag: 'Auth', summary: 'Sign in and receive an access token plus a refresh cookie', access: 'public' },
  'POST /api/v1/auth/refresh': { tag: 'Auth', summary: 'Rotate the refresh cookie and get a new access token', access: 'public' },
  'POST /api/v1/auth/logout': { tag: 'Auth', summary: 'Revoke the current refresh token and clear the cookie', access: 'public' },
  'POST /api/v1/auth/logout-all': { tag: 'Auth', summary: 'Revoke every refresh token of the account', access: 'signed-in' },
  'POST /api/v1/auth/forgot-password': { tag: 'Auth', summary: 'Email a password reset link when the account exists', access: 'public' },
  'POST /api/v1/auth/reset-password': { tag: 'Auth', summary: 'Set a new password with a reset link token and end old sessions', access: 'public' },
  'POST /api/v1/auth/verify-email': { tag: 'Auth', summary: 'Confirm an email address with a verification token', access: 'public' },
  'POST /api/v1/auth/verify-email/send': { tag: 'Auth', summary: 'Send a new email verification link to the signed-in user', access: 'signed-in' },
  'GET /api/v1/auth/me': { tag: 'Auth', summary: 'Read the signed-in profile', access: 'signed-in' },
  'PATCH /api/v1/auth/me': { tag: 'Auth', summary: 'Update name or phone', access: 'signed-in' },

  // Shops
  'POST /api/v1/shops': { tag: 'Shops', summary: 'Register a shop (starts PENDING)', access: 'owner' },

  // Clinics
  'GET /api/v1/clinics': { tag: 'Clinics', summary: 'List approved clinics with search by name, doctor, specialty or city', access: 'public' },
  'GET /api/v1/clinics/:slug': { tag: 'Clinics', summary: 'Read a public clinic page with open slots in the next days', access: 'public' },
  'POST /api/v1/clinics': { tag: 'Clinics', summary: 'Register a clinic profile with its doctor details (starts PENDING)', access: 'owner-account' },

  // Salons
  'GET /api/v1/salons': { tag: 'Salons', summary: 'List approved salons with search by name, stylist, service type or city', access: 'public' },
  'GET /api/v1/salons/:slug': { tag: 'Salons', summary: 'Read a public salon page with services and open slots in the next days', access: 'public' },
  'POST /api/v1/salons': { tag: 'Salons', summary: 'Register a salon profile with its service type and UPI payment mode (starts PENDING)', access: 'owner-account' },

  // Marketplace
  'GET /api/v1/marketplace/categories': { tag: 'Marketplace', summary: 'List marketplace categories with approved shop counts', access: 'public' },
  'GET /api/v1/marketplace/cities': { tag: 'Marketplace', summary: 'List cities that have approved shops', access: 'public' },
  'GET /api/v1/marketplace/shops': { tag: 'Marketplace', summary: 'Search approved shops by text, category, city or distance', access: 'public' },
  'GET /api/v1/marketplace/shops/:slug': { tag: 'Marketplace', summary: 'Read a public storefront by shop slug', access: 'public' },
  'GET /api/v1/marketplace/shops/:slug/products/:productSlug': { tag: 'Marketplace', summary: 'Read one public product of a storefront by shop and product slug', access: 'public' },

  // Subscription
  'GET /api/v1/subscription/plans': { tag: 'Subscription', summary: 'List active plans with monthly and yearly prices', access: 'public' },
  'POST /api/v1/subscription/razorpay/webhook': { tag: 'Subscription', summary: 'Razorpay webhook for captured plan payments (raw body signature checked)', access: 'public' },

  // Addresses and favourites
  'GET /api/v1/addresses': { tag: 'Addresses', summary: 'List the signed-in user saved addresses', access: 'signed-in' },
  'POST /api/v1/addresses': { tag: 'Addresses', summary: 'Save a delivery address', access: 'signed-in' },
  'PATCH /api/v1/addresses/:addressId': { tag: 'Addresses', summary: 'Update an own saved address', access: 'signed-in' },
  'DELETE /api/v1/addresses/:addressId': { tag: 'Addresses', summary: 'Remove an own saved address', access: 'signed-in' },
  'GET /api/v1/favorites': { tag: 'Favorites', summary: 'List the signed-in user favourite shops', access: 'signed-in' },
  'POST /api/v1/favorites/:shopId': { tag: 'Favorites', summary: 'Save a visible shop to favourites', access: 'signed-in' },
  'DELETE /api/v1/favorites/:shopId': { tag: 'Favorites', summary: 'Remove a shop from favourites', access: 'signed-in' },

  // Reviews
  'GET /api/v1/reviews/shop/:slug': { tag: 'Reviews', summary: 'List published customer reviews for a visible shop', access: 'public' },
  'POST /api/v1/reviews': { tag: 'Reviews', summary: 'Review a shop once for a delivered and paid order', access: 'customer' },

  // Cart
  'GET /api/v1/cart': { tag: 'Cart', summary: 'Read the cart', access: 'customer' },
  'POST /api/v1/cart/items': { tag: 'Cart', summary: 'Add a product to the cart', access: 'customer' },
  'PATCH /api/v1/cart/items/:itemId': { tag: 'Cart', summary: 'Change the quantity of a cart item', access: 'customer' },
  'DELETE /api/v1/cart/items/:itemId': { tag: 'Cart', summary: 'Remove a cart item', access: 'customer' },
  'DELETE /api/v1/cart': { tag: 'Cart', summary: 'Empty the cart', access: 'customer' },

  // Orders (customer)
  'GET /api/v1/orders/checkout-summary': { tag: 'Orders', summary: 'Quote the cart before checkout', access: 'customer' },
  'POST /api/v1/orders': { tag: 'Orders', summary: 'Place an order', access: 'customer' },
  'GET /api/v1/orders': { tag: 'Orders', summary: 'List the signed-in customer orders', access: 'customer' },
  'GET /api/v1/orders/:orderId': { tag: 'Orders', summary: 'Read one own order with UPI details', access: 'customer' },
  'POST /api/v1/orders/:orderId/cancel': { tag: 'Orders', summary: 'Cancel an own order before it is closed', access: 'customer' },
  'POST /api/v1/orders/:orderId/payment-proof': { tag: 'Orders', summary: 'Upload UPI reference and payment screenshot', access: 'customer' },

  // Owner: dashboard and shop
  'GET /api/v1/owner/context': { tag: 'Owner', summary: 'List owned shops; a super admin also sees shops where they are active staff', access: 'owner' },
  'GET /api/v1/owner/shop': { tag: 'Owner', summary: 'Read the owner shop with counts and plan', access: 'owner' },
  'PATCH /api/v1/owner/shop': { tag: 'Owner', summary: 'Update the owner shop profile', access: 'owner' },
  'GET /api/v1/owner/shop/qr': { tag: 'Owner', summary: 'Generate the branded PDF QR poster, QR image and public link for the owner shop', access: 'owner' },
  'GET /api/v1/owner/shops/:shopId': { tag: 'Owner', summary: 'Read a shop by ID after an ownership or staff check', access: 'owner-staff' },
  'GET /api/v1/owner/coupons': { tag: 'Owner', summary: 'List the owner shop coupons', access: 'owner' },
  'POST /api/v1/owner/coupons': { tag: 'Owner', summary: 'Create a coupon code for the owner shop', access: 'owner' },
  'PATCH /api/v1/owner/coupons/:couponId': { tag: 'Owner', summary: 'Update an owner shop coupon', access: 'owner' },
  'DELETE /api/v1/owner/coupons/:couponId': { tag: 'Owner', summary: 'Switch off an owner shop coupon', access: 'owner' },
  'GET /api/v1/owner/reviews': { tag: 'Owner', summary: 'List customer reviews for the owner shop', access: 'owner' },
  'PATCH /api/v1/owner/reviews/:reviewId/reply': { tag: 'Owner', summary: 'Add or clear the owner reply to a review', access: 'owner' },
  'GET /api/v1/owner/storefront': { tag: 'Owner', summary: 'Read the storefront theme draft and published version', access: 'owner' },
  'PUT /api/v1/owner/storefront': { tag: 'Owner', summary: 'Save the storefront theme draft', access: 'owner' },
  'POST /api/v1/owner/storefront/publish': { tag: 'Owner', summary: 'Publish the storefront theme draft', access: 'owner' },

  // Owner: analytics and plan
  'GET /api/v1/owner/analytics/overview': { tag: 'Owner', summary: 'Sales and order summary for the owner shop', access: 'owner' },
  'GET /api/v1/owner/analytics/sales': { tag: 'Owner', summary: 'Daily paid sales series', access: 'owner' },
  'GET /api/v1/owner/analytics/products': { tag: 'Owner', summary: 'Top products by paid revenue', access: 'owner' },
  'GET /api/v1/owner/analytics/customers': { tag: 'Owner', summary: 'Customer insights: totals, top buyers and lapsed buyers', access: 'owner' },
  'GET /api/v1/owner/subscription': { tag: 'Owner', summary: 'Read the shop plan, paid dates and payment history', access: 'owner' },
  'POST /api/v1/owner/subscription/razorpay/order': { tag: 'Owner', summary: 'Create a Razorpay order for a plan (UPI checkout)', access: 'owner' },
  'POST /api/v1/owner/subscription/razorpay/verify': { tag: 'Owner', summary: 'Verify a Razorpay payment signature and activate the plan', access: 'owner' },

  // Owner: clinic profile, slots and bookings
  'GET /api/v1/owner/clinic': { tag: 'Owner', summary: 'Read the clinic profile of the signed-in owner or manager', access: 'owner-staff' },
  'PUT /api/v1/owner/clinic': { tag: 'Owner', summary: 'Update the clinic profile and booking settings', access: 'owner' },
  'GET /api/v1/owner/clinic/slots': { tag: 'Owner', summary: 'List clinic time slots with filters and booked patient', access: 'owner-staff' },
  'POST /api/v1/owner/clinic/slots': { tag: 'Owner', summary: 'Create one open clinic time slot', access: 'owner-staff' },
  'POST /api/v1/owner/clinic/slots/generate': { tag: 'Owner', summary: 'Generate open slots for a date range and weekdays', access: 'owner-staff' },
  'PATCH /api/v1/owner/clinic/slots/:slotId': { tag: 'Owner', summary: 'Block or unblock a clinic slot, or change its note', access: 'owner-staff' },
  'DELETE /api/v1/owner/clinic/slots/:slotId': { tag: 'Owner', summary: 'Delete an unbooked clinic slot', access: 'owner-staff' },
  'GET /api/v1/owner/clinic/bookings': { tag: 'Owner', summary: 'List appointments booked at the clinic', access: 'owner-staff' },
  'GET /api/v1/owner/clinic/bookings/:bookingId': { tag: 'Owner', summary: 'Read one clinic appointment', access: 'owner-staff' },
  'PATCH /api/v1/owner/clinic/bookings/:bookingId/status': { tag: 'Owner', summary: 'Confirm, complete, cancel, reject or mark an appointment missed', access: 'owner-staff' },
  'GET /api/v1/owner/clinic/services': { tag: 'Owner', summary: 'List the salon service list with prices and durations', access: 'owner-staff' },
  'POST /api/v1/owner/clinic/services': { tag: 'Owner', summary: 'Add a service to the salon service list', access: 'owner' },
  'PATCH /api/v1/owner/clinic/services/:serviceId': { tag: 'Owner', summary: 'Update a salon service name, price, duration or active flag', access: 'owner' },
  'DELETE /api/v1/owner/clinic/services/:serviceId': { tag: 'Owner', summary: 'Delete a salon service; past bookings keep their snapshot', access: 'owner' },
  'POST /api/v1/owner/clinic/bookings/:bookingId/payment/verify': { tag: 'Owner', summary: 'Confirm a customer booking UPI payment proof', access: 'owner-staff' },
  'POST /api/v1/owner/clinic/bookings/:bookingId/payment/reject': { tag: 'Owner', summary: 'Reject a customer booking UPI payment proof with a reason', access: 'owner-staff' },

  // Owner: orders and deliveries
  'GET /api/v1/owner/orders': { tag: 'Owner', summary: 'List shop orders', access: 'owner-staff' },
  'GET /api/v1/owner/orders/:orderId': { tag: 'Owner', summary: 'Read one shop order', access: 'owner-staff' },
  'PATCH /api/v1/owner/orders/:orderId/status': { tag: 'Owner', summary: 'Move a shop order to the next status', access: 'owner-staff' },
  'POST /api/v1/owner/orders/:orderId/payment/verify': { tag: 'Owner', summary: 'Confirm a customer payment proof', access: 'owner-staff' },
  'POST /api/v1/owner/orders/:orderId/payment/reject': { tag: 'Owner', summary: 'Reject a customer payment proof with a reason', access: 'owner-staff' },
  'GET /api/v1/owner/deliveries': { tag: 'Owner', summary: 'List deliveries (delivery riders see only their own)', access: 'owner-staff' },
  'GET /api/v1/owner/deliveries/:deliveryId': { tag: 'Owner', summary: 'Read one delivery', access: 'owner-staff' },
  'PATCH /api/v1/owner/deliveries/:deliveryId/assign': { tag: 'Owner', summary: 'Assign a delivery to staff or an outside rider', access: 'owner-staff' },
  'PATCH /api/v1/owner/deliveries/:deliveryId': { tag: 'Owner', summary: 'Update delivery status or note', access: 'owner-staff' },

  // Owner: staff
  'GET /api/v1/owner/staff': { tag: 'Owner', summary: 'List staff accounts and the plan staff limit', access: 'owner' },
  'POST /api/v1/owner/staff': { tag: 'Owner', summary: 'Invite an existing account by email', access: 'owner' },
  'PATCH /api/v1/owner/staff/:staffId': { tag: 'Owner', summary: 'Change a staff role or active flag', access: 'owner' },
  'DELETE /api/v1/owner/staff/:staffId': { tag: 'Owner', summary: 'Pause a staff account', access: 'owner' },

  // Owner: uploads, catalogue
  'POST /api/v1/owner/uploads': { tag: 'Owner', summary: 'Upload a shop or product image (multipart field "file")', access: 'owner' },
  'GET /api/v1/owner/categories': { tag: 'Owner', summary: 'List shop product categories', access: 'owner' },
  'POST /api/v1/owner/categories': { tag: 'Owner', summary: 'Create a product category', access: 'owner' },
  'PATCH /api/v1/owner/categories/:categoryId': { tag: 'Owner', summary: 'Update a product category', access: 'owner' },
  'DELETE /api/v1/owner/categories/:categoryId': { tag: 'Owner', summary: 'Remove a product category', access: 'owner' },
  'GET /api/v1/owner/products': { tag: 'Owner', summary: 'List products with search and filters', access: 'owner' },
  'POST /api/v1/owner/products': { tag: 'Owner', summary: 'Create a product', access: 'owner' },
  'GET /api/v1/owner/products/:productId': { tag: 'Owner', summary: 'Read one product', access: 'owner' },
  'PATCH /api/v1/owner/products/:productId': { tag: 'Owner', summary: 'Update a product', access: 'owner' },
  'DELETE /api/v1/owner/products/:productId': { tag: 'Owner', summary: 'Remove a product (soft delete)', access: 'owner' },
  'POST /api/v1/owner/products/:productId/images': { tag: 'Owner', summary: 'Upload up to five product images (field "images")', access: 'owner' },
  'DELETE /api/v1/owner/products/:productId/images/:imageId': { tag: 'Owner', summary: 'Remove a product image', access: 'owner' },

  // Bookings (patient)
  'GET /api/v1/bookings': { tag: 'Bookings', summary: 'List the signed-in patient appointments', access: 'customer' },
  'POST /api/v1/bookings': { tag: 'Bookings', summary: 'Reserve an open clinic slot', access: 'customer' },
  'GET /api/v1/bookings/:bookingId': { tag: 'Bookings', summary: 'Read one own appointment', access: 'customer' },
  'POST /api/v1/bookings/:bookingId/cancel': { tag: 'Bookings', summary: 'Cancel an own appointment before it starts', access: 'customer' },
  'POST /api/v1/bookings/:bookingId/payment-proof': { tag: 'Bookings', summary: 'Upload a UPI reference and payment screenshot for a salon booking', access: 'customer' },

  // Notifications
  'GET /api/v1/notifications': { tag: 'Notifications', summary: 'List own notifications', access: 'signed-in' },
  'GET /api/v1/notifications/unread-count': { tag: 'Notifications', summary: 'Count unread notifications', access: 'signed-in' },
  'POST /api/v1/notifications/read-all': { tag: 'Notifications', summary: 'Mark every own notification as read', access: 'signed-in' },
  'POST /api/v1/notifications/:notificationId/read': { tag: 'Notifications', summary: 'Mark one own notification as read', access: 'signed-in' },

  // Push
  'GET /api/v1/push/public-key': { tag: 'Push', summary: 'Read the VAPID public key and whether push is enabled', access: 'public' },
  'POST /api/v1/push/subscriptions': { tag: 'Push', summary: 'Save a browser push subscription for the signed-in user', access: 'signed-in' },
  'DELETE /api/v1/push/subscriptions': { tag: 'Push', summary: 'Remove an own push subscription by endpoint', access: 'signed-in' },

  // Staff invites
  'GET /api/v1/staff/invites': { tag: 'Staff', summary: 'List own open staff invites', access: 'invitee' },
  'POST /api/v1/staff/invites/:staffId/accept': { tag: 'Staff', summary: 'Accept an own staff invite', access: 'invitee' },
  'POST /api/v1/staff/invites/:staffId/decline': { tag: 'Staff', summary: 'Decline an own staff invite', access: 'invitee' },

  // Admin
  'GET /api/v1/admin/dashboard': { tag: 'Admin', summary: 'Platform count cards', access: 'admin' },
  'GET /api/v1/admin/analytics/overview': { tag: 'Admin', summary: 'Platform sales, plan revenue, top shops and plan mix', access: 'admin' },
  'GET /api/v1/admin/users': { tag: 'Admin', summary: 'List user accounts with search', access: 'admin' },
  'PATCH /api/v1/admin/users/:userId/status': { tag: 'Admin', summary: 'Activate or suspend a user account', access: 'admin' },
  'GET /api/v1/admin/shops': { tag: 'Admin', summary: 'List shops with status filter and search', access: 'admin' },
  'GET /api/v1/admin/shops/:shopId': { tag: 'Admin', summary: 'Shop detail with owner, counts, plan and payments', access: 'admin' },
  'PATCH /api/v1/admin/shops/:shopId': { tag: 'Admin', summary: 'Set the featured and verified flags', access: 'admin' },
  'PATCH /api/v1/admin/shops/:shopId/status': { tag: 'Admin', summary: 'Approve, reject or suspend a shop', access: 'admin' },
  'GET /api/v1/admin/subscriptions': { tag: 'Admin', summary: 'List plan payments (Razorpay and legacy manual)', access: 'admin' },
  'POST /api/v1/admin/subscriptions/:paymentId/approve': { tag: 'Admin', summary: 'Approve a legacy manual plan payment and start or extend the plan', access: 'admin' },
  'POST /api/v1/admin/subscriptions/:paymentId/reject': { tag: 'Admin', summary: 'Reject a legacy manual plan payment with a reason', access: 'admin' },
  'GET /api/v1/admin/categories': { tag: 'Admin', summary: 'List all marketplace categories', access: 'admin' },
  'POST /api/v1/admin/categories': { tag: 'Admin', summary: 'Create a marketplace category', access: 'admin' },
  'PATCH /api/v1/admin/categories/:categoryId': { tag: 'Admin', summary: 'Update a marketplace category', access: 'admin' },
};

type ExpressLayer = { route?: { path: string; methods: Record<string, boolean> }; handle: { stack?: ExpressLayer[]; name?: string } };

/** Reads the mounted routers and returns every API operation. Used by the docs and by the coverage test. */
export function listApiRoutes(): MountedRoute[] {
  const routes: MountedRoute[] = [{ method: 'get', expressPath: '/api/v1/health', path: '/api/v1/health', params: [] }];

  for (const { prefix, router } of apiRouteMounts) {
    const stack = (router as unknown as { stack: ExpressLayer[] }).stack;
    for (const layer of stack) {
      if (!layer.route) continue;
      const routePath = `/api/v1${prefix}${layer.route.path === '/' ? '' : layer.route.path}`;
      const params = Array.from(routePath.matchAll(/:([A-Za-z0-9_]+)/g)).map((match) => match[1] as string);
      const openApiPath = routePath.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
      for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
        if (layer.route.methods[method]) routes.push({ method, expressPath: routePath, path: openApiPath, params });
      }
    }
  }

  return routes;
}

const jsonEnvelope = {
  type: 'object',
  properties: {
    success: { type: 'boolean', example: true },
    data: {},
    meta: {
      type: 'object',
      additionalProperties: true,
      description: 'Pagination data on list endpoints: page, perPage, total, totalPages.',
    },
  },
  required: ['success'],
};

const errorEnvelope = {
  type: 'object',
  properties: {
    success: { type: 'boolean', example: false },
    error: {
      type: 'object',
      properties: {
        code: { type: 'string', example: 'BAD_REQUEST' },
        message: { type: 'string' },
        details: {},
      },
      required: ['code', 'message'],
    },
  },
  required: ['success', 'error'],
};

const AUTH_RESPONSES: Record<Access, string[]> = {
  public: ['400', '429'],
  optional: ['400'],
  'signed-in': ['400', '401', '403', '429'],
  customer: ['400', '401', '403', '404', '429'],
  owner: ['400', '401', '403', '404', '409', '422', '429'],
  'owner-account': ['400', '401', '403', '404', '409', '422', '429'],
  'owner-staff': ['400', '401', '403', '404', '422', '429'],
  admin: ['400', '401', '403', '404', '409', '422', '429'],
  invitee: ['401', '403', '404', '429'],
};

const ERROR_DESCRIPTIONS: Record<string, string> = {
  '400': 'Bad request or business rule rejected the input',
  '401': 'Missing, invalid or expired access token',
  '403': 'The account role or shop membership does not allow this action',
  '404': 'Resource not found, or it belongs to another tenant',
  '409': 'The request conflicts with the current state',
  '422': 'Validation failed; see error.details',
  '429': 'Rate limit reached',
};

export function buildOpenApiDocument() {
  const routes = listApiRoutes();
  const paths: Record<string, Record<string, unknown>> = {};

  for (const route of routes) {
    const doc = ROUTE_DOCS[`${route.method.toUpperCase()} ${route.expressPath}`] ?? {
      tag: 'API',
      summary: `${route.method.toUpperCase()} ${route.expressPath}`,
      access: 'signed-in' as Access,
    };
    const isUpload = route.expressPath.endsWith('/uploads') || route.expressPath.endsWith('/images') || route.expressPath.endsWith('/payment-proof');
    const hasBody = ['post', 'put', 'patch'].includes(route.method) && !isUpload && route.expressPath !== '/api/v1/owner/storefront/publish';
    const successCode = route.method === 'post' && !route.expressPath.endsWith('/webhook') && !route.expressPath.endsWith('/generate') && !route.expressPath.endsWith('/verify') && !route.expressPath.endsWith('/approve') && !route.expressPath.endsWith('/reject') && !route.expressPath.endsWith('/cancel') && !route.expressPath.includes('/read') && !route.expressPath.includes('/logout') && !route.expressPath.includes('/accept') && !route.expressPath.includes('/decline') && !route.expressPath.endsWith('/publish') && !route.expressPath.endsWith('/refresh') && !route.expressPath.endsWith('/login') && !route.expressPath.endsWith('/register') ? '201' : '200';

    const operation: Record<string, unknown> = {
      tags: [doc.tag],
      summary: doc.summary,
      description: `Access: ${ACCESS_LABEL[doc.access]}. Responses use the envelope { success, data, meta? }; errors use { success: false, error: { code, message, details? } }.`,
      ...(route.params.length > 0
        ? {
            parameters: route.params.map((name) => ({
              name,
              in: 'path',
              required: true,
              schema: { type: 'string' },
            })),
          }
        : []),
      ...(doc.access === 'public' || route.expressPath === '/api/v1/auth/refresh'
        ? {}
        : { security: [{ bearerAuth: [] }] }),
      ...(hasBody ? { requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' } } } } } : {}),
      ...(isUpload && ['post', 'put'].includes(route.method)
        ? {
            requestBody: {
              content: {
                ...(route.expressPath.endsWith('/storefront') ? { 'application/json': { schema: { type: 'object' } } } : {}),
                'multipart/form-data': { schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } },
              },
            },
          }
        : {}),
      responses: {
        [successCode]: {
          description: successCode === '201' ? 'Created' : 'Success',
          content: { 'application/json': { schema: jsonEnvelope } },
        },
        ...Object.fromEntries(
          AUTH_RESPONSES[doc.access].map((code) => [
            code,
            { description: ERROR_DESCRIPTIONS[code], content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          ]),
        ),
      },
    };

    paths[route.path] = { ...(paths[route.path] ?? {}), [route.method]: operation };
  }

  return {
    openapi: '3.0.3',
    info: {
      title: 'DukaanHub API',
      version: '1.0.0',
      description:
        'API for the DukaanHub multi-tenant marketplace and shop builder. Send the access token as "Authorization: Bearer <token>". The refresh token lives in an httpOnly cookie. Every shop-scoped read or write resolves the shop from the session or checks ownership and active staff membership on the server.',
    },
    servers: [{ url: '/', description: 'Same origin as the web app' }],
    tags: Object.keys(TAG_DESCRIPTIONS).map((name) => ({ name, description: TAG_DESCRIPTIONS[name] })),
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
      schemas: {
        ErrorResponse: errorEnvelope,
      },
    },
    paths,
  };
}
