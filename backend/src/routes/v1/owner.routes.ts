import { Router } from 'express';
import { z } from 'zod';
import { analyticsController } from '../../controllers/analytics.controller';
import { clinicController } from '../../controllers/clinic.controller';
import { productCategoryController } from '../../controllers/category.controller';
import { productController } from '../../controllers/product.controller';
import { shopController } from '../../controllers/shop.controller';
import { deliveryController } from '../../controllers/delivery.controller';
import { orderController } from '../../controllers/order.controller';
import { staffController } from '../../controllers/staff.controller';
import { subscriptionController } from '../../controllers/subscription.controller';
import { uploadController } from '../../controllers/upload.controller';
import { asyncHandler } from '../../lib/asyncHandler';
import { sendCreated, sendNoContent, sendOk } from '../../lib/http';
import { AppError } from '../../lib/errors';
import { couponService } from '../../services/coupon.service';
import { reviewService } from '../../services/review.service';
import { createCouponSchema, updateCouponSchema } from '../../validators/coupon.schema';
import { requireAuth } from '../../middleware/auth';
import { requireRole, requireShopOwner } from '../../middleware/rbac';
import { imageUpload } from '../../middleware/upload';
import { validate } from '../../middleware/validate';
import { createProductSchema, productQuerySchema, updateProductSchema } from '../../validators/product.schema';
import { updateShopSchema } from '../../validators/shop.schema';
import { createProductCategorySchema, updateProductCategorySchema } from '../../validators/category.schema';
import { storefrontThemeSchema } from '../../validators/storefront.schema';
import {
  orderListQuerySchema,
  rejectPaymentSchema,
  updateOrderStatusSchema,
} from '../../validators/order.schema';
import { assignDeliverySchema, deliveryQuerySchema, updateDeliverySchema } from '../../validators/delivery.schema';
import { inviteStaffSchema, updateStaffSchema } from '../../validators/staff.schema';
import { razorpayOrderSchema, razorpayVerifySchema } from '../../validators/subscription.schema';
import {
  analyticsQuerySchema,
  customersQuerySchema,
  topProductsQuerySchema,
} from '../../validators/analytics.schema';
import { storefrontController } from '../../controllers/storefront.controller';
import {
  createServiceSchema,
  createSlotSchema,
  generateSlotsSchema,
  ownerBookingListQuerySchema,
  slotListQuerySchema,
  updateBookingStatusSchema,
  updateClinicProfileSchema,
  updateServiceSchema,
  updateSlotSchema,
} from '../../validators/clinic.schema';

export const ownerRoutes = Router();

ownerRoutes.use(requireAuth);

// Owner-level dashboard data.
ownerRoutes.get('/context', requireShopOwner, asyncHandler(shopController.listMine));
ownerRoutes.get('/shop', requireShopOwner, asyncHandler(shopController.dashboardShop));
ownerRoutes.patch(
  '/shop',
  requireShopOwner,
  validate({ body: updateShopSchema }),
  asyncHandler(shopController.update),
);
ownerRoutes.get('/shop/qr', requireShopOwner, asyncHandler(shopController.qr));

// Storefront customization. The shop is always resolved from the session owner.
ownerRoutes.get('/storefront', requireShopOwner, asyncHandler(storefrontController.get));
ownerRoutes.put(
  '/storefront',
  requireShopOwner,
  validate({ body: storefrontThemeSchema }),
  asyncHandler(storefrontController.save),
);
ownerRoutes.post('/storefront/publish', requireShopOwner, asyncHandler(storefrontController.publish));

// Analytics and customer insights. Owner-only reads; the shop is always the
// signed-in owner's shop, so one shop can never see another shop's numbers.
ownerRoutes.get(
  '/analytics/overview',
  requireShopOwner,
  validate({ query: analyticsQuerySchema }),
  asyncHandler(analyticsController.ownerOverview),
);
ownerRoutes.get(
  '/analytics/sales',
  requireShopOwner,
  validate({ query: analyticsQuerySchema }),
  asyncHandler(analyticsController.ownerSales),
);
ownerRoutes.get(
  '/analytics/products',
  requireShopOwner,
  validate({ query: topProductsQuerySchema }),
  asyncHandler(analyticsController.ownerProducts),
);
ownerRoutes.get(
  '/analytics/customers',
  requireShopOwner,
  validate({ query: customersQuerySchema }),
  asyncHandler(analyticsController.ownerCustomers),
);

// Plan and Razorpay (UPI) subscription payment. The shop always comes from the
// session owner; a shopId in the body or query is ignored.
ownerRoutes.get('/subscription', requireShopOwner, asyncHandler(subscriptionController.mine));
ownerRoutes.post(
  '/subscription/razorpay/order',
  requireShopOwner,
  validate({ body: razorpayOrderSchema }),
  asyncHandler(subscriptionController.razorpayOrder),
);
ownerRoutes.post(
  '/subscription/razorpay/verify',
  requireShopOwner,
  validate({ body: razorpayVerifySchema }),
  asyncHandler(subscriptionController.razorpayVerify),
);

// Shop orders. The shop is resolved from the session owner, so a request can
// never reach another shop's orders.
// Orders allow the owner and accepted staff. The service checks the staff role.
const shopTeam = requireRole('SHOP_OWNER', 'STAFF', 'SUPER_ADMIN');

ownerRoutes.get('/orders', shopTeam, validate({ query: orderListQuerySchema }), asyncHandler(orderController.listForShop));
ownerRoutes.get(
  '/orders/:orderId',
  shopTeam,
  validate({ params: z.object({ orderId: z.string().min(1).max(64) }) }),
  asyncHandler(orderController.getForShop),
);
ownerRoutes.patch(
  '/orders/:orderId/status',
  shopTeam,
  validate({
    params: z.object({ orderId: z.string().min(1).max(64) }),
    body: updateOrderStatusSchema,
  }),
  asyncHandler(orderController.updateStatus),
);
ownerRoutes.post(
  '/orders/:orderId/payment/verify',
  shopTeam,
  validate({
    params: z.object({ orderId: z.string().min(1).max(64) }),
    body: z.object({ note: z.string().trim().max(300).optional().nullable() }),
  }),
  asyncHandler(orderController.verifyPayment),
);
ownerRoutes.post(
  '/orders/:orderId/payment/reject',
  shopTeam,
  validate({
    params: z.object({ orderId: z.string().min(1).max(64) }),
    body: rejectPaymentSchema,
  }),
  asyncHandler(orderController.rejectPayment),
);

// Staff accounts belong to one shop and are managed by its owner.
ownerRoutes.get('/staff', requireShopOwner, asyncHandler(staffController.list));
ownerRoutes.post(
  '/staff',
  requireShopOwner,
  validate({ body: inviteStaffSchema }),
  asyncHandler(staffController.invite),
);
ownerRoutes.patch(
  '/staff/:staffId',
  requireShopOwner,
  validate({ params: z.object({ staffId: z.string().min(1).max(64) }), body: updateStaffSchema }),
  asyncHandler(staffController.update),
);
ownerRoutes.delete(
  '/staff/:staffId',
  requireShopOwner,
  validate({ params: z.object({ staffId: z.string().min(1).max(64) }) }),
  asyncHandler(staffController.deactivate),
);

// Deliveries. Owners and managers see all; a delivery staff member sees only
// the deliveries assigned to them (enforced in the service).
const shopDeliveries = requireRole('SHOP_OWNER', 'STAFF', 'SUPER_ADMIN');
ownerRoutes.get(
  '/deliveries',
  shopDeliveries,
  validate({ query: deliveryQuerySchema }),
  asyncHandler(deliveryController.list),
);
ownerRoutes.get(
  '/deliveries/:deliveryId',
  shopDeliveries,
  validate({ params: z.object({ deliveryId: z.string().min(1).max(64) }) }),
  asyncHandler(deliveryController.get),
);
ownerRoutes.patch(
  '/deliveries/:deliveryId/assign',
  shopDeliveries,
  validate({
    params: z.object({ deliveryId: z.string().min(1).max(64) }),
    body: assignDeliverySchema,
  }),
  asyncHandler(deliveryController.assign),
);
ownerRoutes.patch(
  '/deliveries/:deliveryId',
  shopDeliveries,
  validate({
    params: z.object({ deliveryId: z.string().min(1).max(64) }),
    body: updateDeliverySchema,
  }),
  asyncHandler(deliveryController.update),
);

// Authenticated image upload for shop branding and products.
ownerRoutes.post('/uploads', requireShopOwner, imageUpload.single('file'), asyncHandler(uploadController.image));

// Product categories
ownerRoutes.get('/categories', requireShopOwner, asyncHandler(productCategoryController.list));
ownerRoutes.post(
  '/categories',
  requireShopOwner,
  validate({ body: createProductCategorySchema }),
  asyncHandler(productCategoryController.create),
);
ownerRoutes.patch(
  '/categories/:categoryId',
  requireShopOwner,
  validate({
    params: z.object({ categoryId: z.string().min(1).max(64) }),
    body: updateProductCategorySchema,
  }),
  asyncHandler(productCategoryController.update),
);
ownerRoutes.delete(
  '/categories/:categoryId',
  requireShopOwner,
  validate({ params: z.object({ categoryId: z.string().min(1).max(64) }) }),
  asyncHandler(productCategoryController.remove),
);

// Products
ownerRoutes.get('/products', requireShopOwner, validate({ query: productQuerySchema }), asyncHandler(productController.list));
ownerRoutes.post(
  '/products',
  requireShopOwner,
  validate({ body: createProductSchema }),
  asyncHandler(productController.create),
);
ownerRoutes.get(
  '/products/:productId',
  requireShopOwner,
  validate({ params: z.object({ productId: z.string().min(1).max(64) }) }),
  asyncHandler(productController.get),
);
ownerRoutes.patch(
  '/products/:productId',
  requireShopOwner,
  validate({ params: z.object({ productId: z.string().min(1).max(64) }), body: updateProductSchema }),
  asyncHandler(productController.update),
);
ownerRoutes.delete(
  '/products/:productId',
  requireShopOwner,
  validate({ params: z.object({ productId: z.string().min(1).max(64) }) }),
  asyncHandler(productController.remove),
);
ownerRoutes.post(
  '/products/:productId/images',
  requireShopOwner,
  validate({ params: z.object({ productId: z.string().min(1).max(64) }) }),
  imageUpload.array('images', 5),
  asyncHandler(productController.uploadImages),
);
ownerRoutes.delete(
  '/products/:productId/images/:imageId',
  requireShopOwner,
  validate({ params: z.object({ productId: z.string().min(1).max(64), imageId: z.string().min(1).max(64) }) }),
  asyncHandler(productController.removeImage),
);

// Clinic profile, time slots and patient bookings. The clinic is always
// resolved from the session; the service checks that it is a CLINIC and that
// the caller is the owner or an accepted manager. Cross-tenant IDs answer 404.
const clinicTeam = requireRole('SHOP_OWNER', 'STAFF', 'SUPER_ADMIN');
const clinicSlotParams = z.object({ slotId: z.string().min(1).max(64) });
const clinicBookingParams = z.object({ bookingId: z.string().min(1).max(64) });

ownerRoutes.get('/clinic', clinicTeam, asyncHandler(clinicController.getMine));
ownerRoutes.put(
  '/clinic',
  requireShopOwner,
  validate({ body: updateClinicProfileSchema }),
  asyncHandler(clinicController.updateMine),
);
ownerRoutes.get(
  '/clinic/slots',
  clinicTeam,
  validate({ query: slotListQuerySchema }),
  asyncHandler(clinicController.listSlots),
);
ownerRoutes.post(
  '/clinic/slots',
  clinicTeam,
  validate({ body: createSlotSchema }),
  asyncHandler(clinicController.createSlot),
);
ownerRoutes.post(
  '/clinic/slots/generate',
  clinicTeam,
  validate({ body: generateSlotsSchema }),
  asyncHandler(clinicController.generateSlots),
);
ownerRoutes.patch(
  '/clinic/slots/:slotId',
  clinicTeam,
  validate({ params: clinicSlotParams, body: updateSlotSchema }),
  asyncHandler(clinicController.updateSlot),
);
ownerRoutes.delete(
  '/clinic/slots/:slotId',
  clinicTeam,
  validate({ params: clinicSlotParams }),
  asyncHandler(clinicController.deleteSlot),
);
ownerRoutes.get(
  '/clinic/bookings',
  clinicTeam,
  validate({ query: ownerBookingListQuerySchema }),
  asyncHandler(clinicController.listOwnerBookings),
);
ownerRoutes.get(
  '/clinic/bookings/:bookingId',
  clinicTeam,
  validate({ params: clinicBookingParams }),
  asyncHandler(clinicController.getOwnerBooking),
);
ownerRoutes.patch(
  '/clinic/bookings/:bookingId/status',
  clinicTeam,
  validate({ params: clinicBookingParams, body: updateBookingStatusSchema }),
  asyncHandler(clinicController.updateBookingStatus),
);

// Salon service list. Owner only; a clinic gets 404 and a manager gets 403.
const clinicServiceParams = z.object({ serviceId: z.string().min(1).max(64) });
ownerRoutes.get('/clinic/services', clinicTeam, asyncHandler(clinicController.listServices));
ownerRoutes.post(
  '/clinic/services',
  requireShopOwner,
  validate({ body: createServiceSchema }),
  asyncHandler(clinicController.createService),
);
ownerRoutes.patch(
  '/clinic/services/:serviceId',
  requireShopOwner,
  validate({ params: clinicServiceParams, body: updateServiceSchema }),
  asyncHandler(clinicController.updateService),
);
ownerRoutes.delete(
  '/clinic/services/:serviceId',
  requireShopOwner,
  validate({ params: clinicServiceParams }),
  asyncHandler(clinicController.deleteService),
);

// Salon UPI payment proof check. Staff with the manager role may check it.
ownerRoutes.post(
  '/clinic/bookings/:bookingId/payment/verify',
  clinicTeam,
  validate({
    params: clinicBookingParams,
    body: z.object({ note: z.string().trim().max(300).optional().nullable() }),
  }),
  asyncHandler(clinicController.verifyBookingPayment),
);
ownerRoutes.post(
  '/clinic/bookings/:bookingId/payment/reject',
  clinicTeam,
  validate({ params: clinicBookingParams, body: rejectPaymentSchema }),
  asyncHandler(clinicController.rejectBookingPayment),
);

// Coupons belong to the owner shop. Delete switches a coupon off so past orders keep their code.
const couponParams = z.object({ couponId: z.string().min(1).max(64) });
ownerRoutes.get(
  '/coupons',
  requireShopOwner,
  asyncHandler(async (req, res) => {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await couponService.listForOwner(req.auth.userId));
  }),
);
ownerRoutes.post(
  '/coupons',
  requireShopOwner,
  validate({ body: createCouponSchema }),
  asyncHandler(async (req, res) => {
    if (!req.auth) throw AppError.unauthorized();
    sendCreated(res, await couponService.createForOwner(req.auth.userId, req.body));
  }),
);
ownerRoutes.patch(
  '/coupons/:couponId',
  requireShopOwner,
  validate({ params: couponParams, body: updateCouponSchema }),
  asyncHandler(async (req, res) => {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await couponService.updateForOwner(req.auth.userId, req.params.couponId as string, req.body));
  }),
);
ownerRoutes.delete(
  '/coupons/:couponId',
  requireShopOwner,
  validate({ params: couponParams }),
  asyncHandler(async (req, res) => {
    if (!req.auth) throw AppError.unauthorized();
    await couponService.deactivateForOwner(req.auth.userId, req.params.couponId as string);
    sendNoContent(res);
  }),
);

// Customer reviews and the owner reply.
const reviewParams = z.object({ reviewId: z.string().min(1).max(64) });
ownerRoutes.get(
  '/reviews',
  requireShopOwner,
  asyncHandler(async (req, res) => {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await reviewService.listForOwner(req.auth.userId));
  }),
);
ownerRoutes.patch(
  '/reviews/:reviewId/reply',
  requireShopOwner,
  validate({ params: reviewParams, body: z.object({ reply: z.string().trim().max(500).nullable() }) }),
  asyncHandler(async (req, res) => {
    if (!req.auth) throw AppError.unauthorized();
    const body = req.body as { reply: string | null };
    sendOk(res, await reviewService.replyForOwner(req.auth.userId, req.params.reviewId as string, body.reply));
  }),
);

// Shop-scoped reads also allow staff; the service verifies active membership.
ownerRoutes.get(
  '/shops/:shopId',
  requireRole('SHOP_OWNER', 'STAFF', 'SUPER_ADMIN'),
  validate({ params: z.object({ shopId: z.string().min(1).max(64) }) }),
  asyncHandler(shopController.getOne),
);
