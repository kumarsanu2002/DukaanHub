import { Router, type Router as ExpressRouter } from 'express';
import { addressRoutes } from './address.routes';
import { adminRoutes } from './admin.routes';
import { authRoutes } from './auth.routes';
import { bookingRoutes } from './booking.routes';
import { favoriteRoutes } from './favorite.routes';
import { cartRoutes } from './cart.routes';
import { clinicRoutes } from './clinic.routes';
import { salonRoutes } from './salon.routes';
import { orderRoutes } from './order.routes';
import { reviewRoutes } from './review.routes';
import { marketplaceRoutes } from './marketplace.routes';
import { notificationRoutes, pushRoutes } from './notification.routes';
import { ownerRoutes } from './owner.routes';
import { shopRoutes } from './shop.routes';
import { staffRoutes } from './staff.routes';
import { subscriptionRoutes } from './subscription.routes';

/**
 * Single list of mounted routers. The v1 router mounts them and the OpenAPI
 * builder reads the same list, so the docs can never drift from the routes.
 */
export const apiRouteMounts: Array<{ prefix: string; router: ExpressRouter }> = [
  { prefix: '/auth', router: authRoutes },
  { prefix: '/shops', router: shopRoutes },
  { prefix: '/clinics', router: clinicRoutes },
  { prefix: '/salons', router: salonRoutes },
  { prefix: '/marketplace', router: marketplaceRoutes },
  { prefix: '/subscription', router: subscriptionRoutes },
  { prefix: '/addresses', router: addressRoutes },
  { prefix: '/favorites', router: favoriteRoutes },
  { prefix: '/reviews', router: reviewRoutes },
  { prefix: '/cart', router: cartRoutes },
  { prefix: '/orders', router: orderRoutes },
  { prefix: '/bookings', router: bookingRoutes },
  { prefix: '/owner', router: ownerRoutes },
  { prefix: '/notifications', router: notificationRoutes },
  { prefix: '/push', router: pushRoutes },
  { prefix: '/staff', router: staffRoutes },
  { prefix: '/admin', router: adminRoutes },
];

export const v1Router = Router();

v1Router.get('/health', (_req, res) => {
  res.json({ success: true, data: { status: 'ok', version: 'v1' } });
});

for (const { prefix, router } of apiRouteMounts) {
  v1Router.use(prefix, router);
}
