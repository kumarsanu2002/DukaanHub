export type Role = 'CUSTOMER' | 'SHOP_OWNER' | 'STAFF' | 'SUPER_ADMIN';

export type ShopKind = 'SHOP' | 'CLINIC' | 'SALON';

export type PublicUser = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  roles: Role[];
  emailVerifiedAt?: string | null;
  createdAt: string;
  shops?: Array<{ id: string; name: string; slug: string; status: string }>;
};

export type AuthSession = {
  user: PublicUser;
  accessToken: string;
};

export type SubscriptionPlan = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  priceMonthly: number;
  priceYearly: number;
  billingCycle: 'MONTHLY' | 'YEARLY';
  productLimit: number | null;
  staffLimit: number | null;
  features: string[];
  isPopular: boolean;
};

export type SubscriptionSummary = {
  id: string;
  status: 'PENDING' | 'ACTIVE' | 'GRACE' | 'PAST_DUE' | 'EXPIRED' | 'CANCELLED';
  billingCycle: 'MONTHLY' | 'YEARLY';
  startsAt: string | null;
  endsAt: string | null;
  plan: {
    id: string;
    name: string;
    slug: string;
    priceMonthly: number;
    priceYearly: number;
    billingCycle: 'MONTHLY' | 'YEARLY';
    productLimit?: number | null;
  };
};

export type OwnerShop = {
  id: string;
  kind: ShopKind;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  city: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  isVerified: boolean;
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
};

export type ShopCategoryRef = { id: string; name: string; slug: string; icon?: string | null };

export type DayHours = { open: string; close: string } | null;
export type OpeningHours = Record<string, DayHours>;

export type ShopDetail = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  phone: string | null;
  email: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  latitude: number | null;
  longitude: number | null;
  openingHours: OpeningHours | null;
  kind: ShopKind;
  status: OwnerShop['status'];
  rejectionReason: string | null;
  isVerified: boolean;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  deliveryFee: number;
  minOrderAmount: number;
  upiId: string | null;
  upiName: string | null;
  upiQrUrl: string | null;
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
  updatedAt: string;
  categories: ShopCategoryRef[];
  subscription: SubscriptionSummary | null;
};

export type DashboardShop = ShopDetail & {
  counts: { products: number; orders: number };
  subscription: SubscriptionSummary | null;
};

export type ShopQr = {
  url: string;
  slug: string;
  name: string;
  city: string | null;
  fileName: string;
  pdfDataUrl: string;
  pngDataUrl: string;
};

export type AdminDashboardData = {
  users: number;
  shops: number;
  pendingShops: number;
  activeSubscriptions: number;
  subscriptionRevenue30d: number;
  ordersByStatus: Array<{ status: string; count: number }>;
  recentShops: Array<{
    id: string;
    name: string;
    slug: string;
    city: string | null;
    status: string;
    createdAt: string;
    owner: { fullName: string; email: string };
  }>;
};

export type ProductImage = { id: string; url: string; alt: string | null; sortOrder: number };

export type ProductVariant = {
  id: string;
  name: string;
  value: string;
  price: number | null;
  stockQuantity: number;
  sku: string | null;
};

export type Product = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  price: number;
  compareAtPrice: number | null;
  sku: string | null;
  stockQuantity: number;
  trackInventory: boolean;
  taxPercent: number;
  isActive: boolean;
  isFeatured: boolean;
  category: ShopCategoryRef | null;
  images: ProductImage[];
  variants: ProductVariant[];
  createdAt: string;
  updatedAt: string;
};

export type ProductCategoryItem = {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
  createdAt?: string;
};

export type MarketplaceCategory = {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  description: string | null;
  shopCount?: number;
  sortOrder?: number;
  isActive?: boolean;
};

export type AdminShopRow = {
  id: string;
  name: string;
  slug: string;
  status: OwnerShop['status'];
  city: string | null;
  addressLine1: string | null;
  phone: string | null;
  logoUrl: string | null;
  rejectionReason: string | null;
  upiId: string | null;
  createdAt: string;
  productCount: number;
  categories: ShopCategoryRef[];
  owner: { id: string; fullName: string; email: string; phone: string | null };
};

export type SubscriptionPaymentStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export type SubscriptionPaymentRecord = {
  id: string;
  shopId: string;
  plan: { id: string; name: string; slug: string };
  billingCycle: 'MONTHLY' | 'YEARLY';
  amount: number;
  method: 'MANUAL' | 'RAZORPAY';
  gatewayPaymentId: string | null;
  paymentRef: string | null;
  proofUrl: string | null;
  status: SubscriptionPaymentStatus;
  submittedAt: string;
  reviewedAt: string | null;
  rejectionReason: string | null;
  periodStartsAt: string | null;
  periodEndsAt: string | null;
};

export type ActiveSubscription = {
  id: string;
  status: 'PENDING' | 'ACTIVE' | 'GRACE' | 'EXPIRED' | 'CANCELLED';
  storedStatus: string;
  billingCycle: 'MONTHLY' | 'YEARLY';
  amount: number;
  startsAt: string | null;
  endsAt: string | null;
  graceEndsAt: string | null;
  daysLeft: number | null;
  graceDaysLeft: number | null;
  paymentRef: string | null;
  paymentProofUrl: string | null;
  submittedAt: string;
  verifiedAt: string | null;
  rejectionReason: string | null;
  plan: SubscriptionPlan;
};

export type RazorpayOrderResponse = {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
  planName: string;
  billingCycle: 'MONTHLY' | 'YEARLY';
  prefill: { name: string; email: string; contact: string };
};

export type OwnerSubscriptionData = {
  shopId: string;
  shopName: string;
  graceDays: number;
  gateway: { enabled: boolean };
  subscription: ActiveSubscription | null;
  pendingPayment: SubscriptionPaymentRecord | null;
  payments: SubscriptionPaymentRecord[];
};

export type AdminSubscriptionPayment = SubscriptionPaymentRecord & {
  shop: { id: string; name: string; slug: string; owner: { fullName: string; email: string } };
};

export type AdminShopDetail = {
  id: string;
  name: string;
  slug: string;
  status: OwnerShop['status'];
  city: string | null;
  addressLine1: string | null;
  phone: string | null;
  logoUrl: string | null;
  upiId: string | null;
  rejectionReason: string | null;
  isFeatured: boolean;
  isVerified: boolean;
  createdAt: string;
  owner: { id: string; fullName: string; email: string; phone: string | null; isActive: boolean };
  categories: ShopCategoryRef[];
  subscription: ActiveSubscription | null;
  payments: SubscriptionPaymentRecord[];
  counts: { products: number; orders: number; staff: number };
};

export type CustomerSummary = {
  totalCustomers: number;
  newCustomers: number;
  repeatCustomers: number;
  repeatRate: number;
  lapsedCustomers: number;
  averageSpend: number;
};

export type OwnerAnalyticsOverview = {
  days: number;
  range: { from: string; to: string };
  sales: {
    total: number;
    previousTotal: number;
    changePercent: number | null;
    paidOrders: number;
    previousPaidOrders: number;
    averageOrderValue: number;
  };
  orders: {
    placed: number;
    byStatus: Array<{ status: OrderStatus; count: number }>;
    pendingPaymentCount: number;
    pendingPaymentAmount: number;
  };
  customers: CustomerSummary;
};

export type AnalyticsSalesSeries = {
  days: number;
  points: Array<{ date: string; orders: number; sales: number }>;
};

export type OwnerTopProducts = {
  days: number;
  items: Array<{ productId: string | null; name: string; units: number; revenue: number }>;
};

export type CustomerInsightRow = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  orders: number;
  paidSpend: number;
  firstOrderAt: string;
  lastOrderAt: string;
  isRepeat: boolean;
  daysSinceLastOrder: number;
};

export type OwnerCustomerInsights = {
  days: number;
  range: { from: string; to: string };
  lapsedAfterDays: number;
  summary: CustomerSummary;
  topCustomers: CustomerInsightRow[];
  lapsedCustomers: CustomerInsightRow[];
};

export type AdminAnalytics = {
  days: number;
  users: { total: number; new: number };
  shops: { total: number; new: number };
  gmv: { total: number; previousTotal: number; changePercent: number | null; paidOrders: number; previousPaidOrders: number };
  subscriptionRevenue: { total: number; previousTotal: number; changePercent: number | null; approvedPayments: number };
  topShops: Array<{ shopId: string; name: string; slug: string; city: string | null; sales: number; paidOrders: number }>;
  planMix: Array<{ planId: string; name: string; slug: string; shops: number }>;
};

export type MarketplaceCity = { city: string; shopCount: number };

export type StorefrontTheme = {
  accent: 'teal' | 'indigo' | 'rose' | 'amber' | 'emerald' | 'slate';
  font: 'sans' | 'serif' | 'rounded';
  layout: 'grid' | 'showcase';
  hero: {
    heading: string | null;
    subheading: string | null;
    imageUrl: string | null;
    style: 'gradient' | 'image' | 'plain';
  };
  announcement: string | null;
  showFeatured: boolean;
  showCategories: boolean;
  showAbout: boolean;
  productColumns: 2 | 3 | 4;
};

export type DiscoveryShop = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  city: string | null;
  state: string | null;
  addressLine1: string | null;
  latitude: number | null;
  longitude: number | null;
  isFeatured: boolean;
  isVerified: boolean;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  deliveryFee: number;
  minOrderAmount: number;
  ratingAvg: number;
  ratingCount: number;
  openingHours?: OpeningHours | null;
  productCount: number;
  categories: ShopCategoryRef[];
  distanceKm: number | null;
};

export type StorefrontProduct = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  price: number;
  compareAtPrice: number | null;
  stockQuantity: number;
  trackInventory: boolean;
  isFeatured: boolean;
  category: ShopCategoryRef | null;
  images: ProductImage[];
  variants: Array<{ id: string; name: string; value: string; price: number | null; stockQuantity: number }>;
};

export type PublicStorefront = {
  shop: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    logoUrl: string | null;
    bannerUrl: string | null;
    phone: string | null;
    email: string | null;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    state: string | null;
    postalCode: string | null;
    latitude: number | null;
    longitude: number | null;
    openingHours: OpeningHours | null;
    isVerified: boolean;
    pickupEnabled: boolean;
    deliveryEnabled: boolean;
    deliveryFee: number;
    minOrderAmount: number;
    upiId: string | null;
    upiName: string | null;
    upiQrUrl: string | null;
    ratingAvg: number;
    ratingCount: number;
    categories: ShopCategoryRef[];
  };
  theme: StorefrontTheme;
  themePublished: boolean;
  themeRevision: number;
  categories: Array<{ id: string; name: string; slug: string; productCount: number }>;
  featuredProducts: StorefrontProduct[];
  products: StorefrontProduct[];
  pagination: { page: number; perPage: number; total: number; totalPages: number };
};

export type PublicProductShop = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  city: string | null;
  state: string | null;
  isVerified: boolean;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  deliveryFee: number;
  minOrderAmount: number;
  upiId: string | null;
  ratingAvg: number;
  ratingCount: number;
};

export type PublicProductDetail = {
  shop: PublicProductShop;
  product: StorefrontProduct;
  theme: StorefrontTheme;
};

export type OwnerStorefront = {
  shop: {
    id: string;
    name: string;
    slug: string;
    status: OwnerShop['status'];
    logoUrl: string | null;
    bannerUrl: string | null;
    city: string | null;
  };
  theme: StorefrontTheme;
  liveTheme: StorefrontTheme | null;
  revision: number;
  isPublished: boolean;
  publishedAt: string | null;
  hasUnpublishedChanges: boolean;
  publicUrl: string;
};

export type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  data: unknown;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
};

export type NotificationPage = {
  items: NotificationItem[];
  unread: number;
  pagination: { page: number; perPage: number; total: number; totalPages: number };
};

export type StaffRole = 'MANAGER' | 'ORDER_MANAGER' | 'DELIVERY';

export type StaffMember = {
  id: string;
  role: StaffRole;
  isActive: boolean;
  invitedAt: string;
  acceptedAt: string | null;
  status: 'INVITED' | 'ACTIVE' | 'INACTIVE';
  user: { id: string; fullName: string; email: string; phone: string | null; isActive: boolean };
};

export type StaffInvite = {
  id: string;
  role: StaffRole;
  invitedAt: string;
  shop: { id: string; name: string; slug: string; logoUrl: string | null; city: string | null };
};

export type DeliveryStatus = 'PENDING' | 'ASSIGNED' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'FAILED';

export type DeliveryRow = {
  id: string;
  orderId: string;
  method: 'DELIVERY' | 'PICKUP';
  status: DeliveryStatus;
  assigneeStaffId: string | null;
  assigneeName: string | null;
  assigneePhone: string | null;
  trackingNote: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
  order: {
    id: string;
    orderNumber: string;
    status: OrderStatus;
    paymentStatus: PaymentStatus;
    total: number;
    deliveryMethod: 'DELIVERY' | 'PICKUP';
    deliveryAddress: DeliveryAddress | null;
    customerNote: string | null;
    customer: { id: string; fullName: string; phone: string | null; email: string };
    itemSummary: string;
  };
};

export type DeliveryPage = {
  items: DeliveryRow[];
  pagination: { page: number; perPage: number; total: number; totalPages: number };
};

export type OrderStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'PREPARING'
  | 'READY_FOR_PICKUP'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export type PaymentStatus = 'UNPAID' | 'VERIFICATION_PENDING' | 'PAID' | 'REJECTED' | 'REFUNDED';

export type DeliveryAddress = {
  recipientName: string;
  phone: string;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  postalCode: string;
};

export type CartLine = {
  id: string;
  productId: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  taxPercent: number;
  trackInventory: boolean;
  stockQuantity: number;
  available: boolean;
};

export type Cart = {
  id: string;
  shop: {
    id: string;
    name: string;
    slug: string;
    status: ShopDetail['status'];
    logoUrl: string | null;
    deliveryFee: number;
    minOrderAmount: number;
    pickupEnabled: boolean;
    deliveryEnabled: boolean;
  } | null;
  items: CartLine[];
  totals: {
    subtotal: number;
    taxTotal: number;
    itemCount: number;
    minOrderAmount: number;
    minOrderShortfall: number;
    total: number;
  };
  updatedAt: string;
};

export type SavedAddress = {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postalCode: string;
  isDefault: boolean;
};

export type CheckoutQuote = {
  shop: {
    id: string;
    name: string;
    slug: string;
    deliveryEnabled: boolean;
    pickupEnabled: boolean;
    deliveryFee: number;
    minOrderAmount: number;
  };
  items: Array<{
    productId: string;
    name: string;
    imageUrl: string | null;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  deliveryMethod: 'DELIVERY' | 'PICKUP';
  subtotal: number;
  taxTotal: number;
  discountTotal: number;
  couponCode: string | null;
  deliveryFee: number;
  total: number;
  minOrderAmount: number;
  minOrderShortfall: number;
};

export type OrderItem = {
  id: string;
  productId: string | null;
  productName: string;
  productSku: string | null;
  variantLabel: string | null;
  imageUrl: string | null;
  unitPrice: number;
  quantity: number;
  taxPercent: number;
  taxAmount: number;
  lineTotal: number;
};

export type Order = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  deliveryMethod: 'DELIVERY' | 'PICKUP';
  subtotal: number;
  taxTotal: number;
  deliveryFee: number;
  discountTotal: number;
  couponCode?: string | null;
  review?: { id: string; rating: number; comment: string | null; ownerReply: string | null; createdAt: string } | null;
  total: number;
  customerNote: string | null;
  shopNote: string | null;
  deliveryAddress: DeliveryAddress | null;
  placedAt: string;
  acceptedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  updatedAt: string;
  shop: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    phone: string | null;
    addressLine1: string | null;
    city: string | null;
  };
  customer: { id: string; fullName: string; email: string; phone: string | null };
  items: OrderItem[];
  payment: {
    id: string;
    status: PaymentStatus;
    method: string;
    amount: number;
    upiTransactionRef: string | null;
    proofUrl: string | null;
    submittedAt: string | null;
    verifiedAt: string | null;
    rejectionReason: string | null;
  } | null;
  delivery: {
    id: string;
    method: 'DELIVERY' | 'PICKUP';
    status: string;
    trackingNote: string | null;
    deliveredAt: string | null;
  } | null;
  history: Array<{ id: string; status: OrderStatus; note: string | null; createdAt: string }>;
  upi: {
    shopUpiId: string | null;
    shopUpiName: string;
    shopUpiQrUrl: string | null;
    amount: number;
    note: string;
    uri: string | null;
    qrDataUrl: string | null;
  } | null;
};

export type OrderPage = {
  items: Order[];
  pagination: { page: number; perPage: number; total: number; totalPages: number };
};

export type ClinicProfileInfo = {
  doctorName: string;
  qualification: string | null;
  specialty: string;
  registrationNumber: string | null;
  bio: string | null;
  consultationFee: number;
  slotDurationMinutes: number;
  isAcceptingBookings: boolean;
  paymentMode: BookingPaymentMode;
};

export type BookingPaymentMode = 'PAY_AT_VENUE' | 'UPI_PROOF';
export type BookingPaymentStatus = 'UNPAID' | 'VERIFICATION_PENDING' | 'PAID' | 'REJECTED' | 'REFUNDED';

export type PublicClinic = {
  id: string;
  kind: ShopKind;
  name: string;
  slug: string;
  status: OwnerShop['status'];
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  phone: string | null;
  email: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  latitude?: number | null;
  longitude?: number | null;
  openingHours: OpeningHours | null;
  isFeatured: boolean;
  isVerified: boolean;
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
  upiId: string | null;
  profile: ClinicProfileInfo | null;
};

export type PublicClinicSlot = { id: string; startsAt: string; endsAt: string; note: string | null };

export type PublicClinicService = { id: string; name: string; price: number; durationMinutes: number };

export type OwnerBookingService = {
  id: string;
  name: string;
  price: number;
  durationMinutes: number;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type PublicClinicDetail = {
  clinic: PublicClinic;
  isAcceptingBookings: boolean;
  slots: PublicClinicSlot[];
  services: PublicClinicService[];
};

export type OwnerClinicSlot = {
  id: string;
  startsAt: string;
  endsAt: string;
  status: 'OPEN' | 'BOOKED' | 'BLOCKED';
  note: string | null;
  booking: { id: string; bookingNumber: string; patientName: string; status: BookingStatus } | null;
};

export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED' | 'REJECTED' | 'NO_SHOW';

export type BookingItem = {
  id: string;
  serviceId: string | null;
  name: string;
  price: number;
  durationMinutes: number;
};

export type Booking = {
  id: string;
  bookingNumber: string;
  status: BookingStatus;
  patientName: string;
  patientPhone: string;
  reason: string | null;
  fee: number;
  doctorName: string;
  specialty: string;
  startsAt: string;
  endsAt: string;
  slotNote: string | null;
  clinicNote: string | null;
  cancelReason: string | null;
  paymentMode: BookingPaymentMode;
  paymentStatus: BookingPaymentStatus;
  paymentRef: string | null;
  paymentProofUrl: string | null;
  paymentSubmittedAt: string | null;
  paymentVerifiedAt: string | null;
  paymentRejectionReason: string | null;
  items: BookingItem[];
  totalDurationMinutes: number;
  bookedAt: string;
  confirmedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  canCancel: boolean;
  clinic: {
    id: string;
    name: string;
    slug: string;
    kind: ShopKind;
    logoUrl: string | null;
    city: string | null;
    addressLine1: string | null;
    phone: string | null;
    upiId: string | null;
    upiName: string | null;
  };
  patient: { id: string; fullName: string; email: string };
};

export type AdminUserRow = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  roles: Role[];
};
