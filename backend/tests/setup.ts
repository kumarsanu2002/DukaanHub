import { prisma } from '../src/lib/prisma';

beforeAll(async () => {
  await prisma.$connect();
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "BookingItem", "BookingService", "Booking", "ClinicSlot", "ClinicProfile", "AuditLog", "PushSubscription", "Notification", "Review", "FavoriteShop", "Coupon",
      "Delivery", "Payment", "OrderStatusHistory", "OrderItem", "Order",
      "CartItem", "Cart", "CustomerAddress", "ProductVariant", "ProductImage",
      "Product", "ProductCategory", "ShopBanner", "ShopThemeRevision",
      "ShopTheme", "SubscriptionPayment", "ShopSubscription", "Staff", "ShopCategoryMapping",
      "ShopCategory", "SubscriptionPlan", "Shop", "RefreshToken",
      "UserRole", "User"
    RESTART IDENTITY CASCADE;
  `);
});

afterAll(async () => {
  await prisma.$disconnect();
});
