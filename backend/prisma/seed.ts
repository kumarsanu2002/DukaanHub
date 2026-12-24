import './load-env';
import { PrismaClient, type Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'Dukaan@123';

async function upsertUser(input: {
  email: string;
  fullName: string;
  phone?: string;
  roles: Role[];
  password: string;
}) {
  const passwordHash = await bcrypt.hash(input.password, 12);
  const user = await prisma.user.upsert({
    where: { email: input.email },
    update: { fullName: input.fullName },
    create: {
      email: input.email,
      fullName: input.fullName,
      phone: input.phone,
      passwordHash,
      cart: { create: {} },
      roles: { create: input.roles.map((role) => ({ role })) },
    },
  });
  // Keep roles idempotent for repeated seeds.
  for (const role of input.roles) {
    await prisma.userRole.upsert({
      where: { userId_role: { userId: user.id, role } },
      update: {},
      create: { userId: user.id, role },
    });
  }
  return user;
}

async function main() {
  const admin = await upsertUser({
    email: 'admin@dukaanhub.com',
    fullName: 'Platform Admin',
    roles: ['SUPER_ADMIN'],
    password: DEMO_PASSWORD,
  });

  const owner = await upsertUser({
    email: 'owner@royalfashion.in',
    fullName: 'Aarav Mehta',
    phone: '+919812345670',
    roles: ['CUSTOMER', 'SHOP_OWNER'],
    password: DEMO_PASSWORD,
  });

  const secondOwner = await upsertUser({
    email: 'owner@spicebazaar.in',
    fullName: 'Meera Iyer',
    phone: '+919812345671',
    roles: ['CUSTOMER', 'SHOP_OWNER'],
    password: DEMO_PASSWORD,
  });

  await upsertUser({
    email: 'customer@example.com',
    fullName: 'Riya Sharma',
    phone: '+919812345672',
    roles: ['CUSTOMER'],
    password: DEMO_PASSWORD,
  });

  // Both plans include the same features. Each plan has one fixed billing
  // cycle, so both price columns carry the plan price; only the price for the
  // plan's own cycle is ever used.
  const planFeatures = [
    'Unlimited products',
    'Staff accounts with roles and permissions',
    'Storefront customization and themes',
    'Order, UPI payment and delivery management',
    'Clinic profile and patient bookings',
    'Sales analytics and customer insights',
  ];

  const plans = [
    {
      name: 'Monthly plan',
      slug: 'monthly',
      description: 'All features, billed every month.',
      billingCycle: 'MONTHLY' as const,
      priceMonthly: 299,
      priceYearly: 299,
      productLimit: null,
      staffLimit: 10,
      sortOrder: 1,
      isPopular: false,
      features: planFeatures,
    },
    {
      name: 'Yearly plan',
      slug: 'yearly',
      description: 'All features for one year. Save ₹588 compared with 12 monthly payments.',
      billingCycle: 'YEARLY' as const,
      priceMonthly: 3000,
      priceYearly: 3000,
      productLimit: null,
      staffLimit: 10,
      sortOrder: 2,
      isPopular: true,
      features: planFeatures,
    },
  ];

  for (const plan of plans) {
    await prisma.subscriptionPlan.upsert({
      where: { slug: plan.slug },
      update: { ...plan },
      create: { ...plan },
    });
  }

  // The old tiers are gone. Move any rows that still point at them to the
  // Monthly plan, then delete the retired plans.
  const monthlyPlan = await prisma.subscriptionPlan.findUniqueOrThrow({ where: { slug: 'monthly' } });
  const legacySlugs = ['starter', 'business', 'enterprise'];
  await prisma.shopSubscription.updateMany({
    where: { plan: { slug: { in: legacySlugs } } },
    data: { planId: monthlyPlan.id, billingCycle: 'MONTHLY', amount: 299 },
  });
  await prisma.subscriptionPayment.updateMany({
    where: { plan: { slug: { in: legacySlugs } } },
    data: { planId: monthlyPlan.id },
  });
  await prisma.subscriptionPlan.deleteMany({ where: { slug: { in: legacySlugs } } });

  const categories = [
    { name: 'Fashion & Apparel', slug: 'fashion', icon: 'shirt' },
    { name: 'Grocery & Daily Needs', slug: 'grocery', icon: 'shopping-basket' },
    { name: 'Electronics', slug: 'electronics', icon: 'smartphone' },
    { name: 'Home & Kitchen', slug: 'home-kitchen', icon: 'lamp' },
    { name: 'Beauty & Care', slug: 'beauty', icon: 'sparkles' },
    { name: 'Food & Beverages', slug: 'food', icon: 'utensils' },
    { name: 'Books & Stationery', slug: 'books', icon: 'book-open' },
    { name: 'Health & Clinics', slug: 'health', icon: 'stethoscope' },
  ];

  for (const [index, category] of categories.entries()) {
    await prisma.shopCategory.upsert({
      where: { slug: category.slug },
      update: { name: category.name, icon: category.icon, sortOrder: index },
      create: { ...category, sortOrder: index },
    });
  }


  const royal = await prisma.shop.upsert({
    where: { slug: 'royal-fashion' },
    update: {},
    create: {
      ownerId: owner.id,
      name: 'Royal Fashion',
      slug: 'royal-fashion',
      description: 'Everyday ethnic and western wear, tailored in the neighbourhood since 2014.',
      phone: '+919812345670',
      email: 'owner@royalfashion.in',
      addressLine1: '12, MG Road Market',
      city: 'Pune',
      state: 'Maharashtra',
      postalCode: '411001',
      latitude: 18.5204,
      longitude: 73.8567,
      status: 'APPROVED',
      isVerified: true,
      isFeatured: true,
      upiId: 'royalfashion@upi',
      upiName: 'Royal Fashion',
      deliveryEnabled: true,
      pickupEnabled: true,
      deliveryFee: 40,
      minOrderAmount: 199,
      openingHours: {
        monday: { open: '10:00', close: '20:30' },
        tuesday: { open: '10:00', close: '20:30' },
        wednesday: { open: '10:00', close: '20:30' },
        thursday: { open: '10:00', close: '20:30' },
        friday: { open: '10:00', close: '20:30' },
        saturday: { open: '10:00', close: '21:30' },
        sunday: { open: '11:00', close: '18:00' },
      },
      categories: {
        create: [{ category: { connect: { slug: 'fashion' } } }],
      },
    },
  });

  const spice = await prisma.shop.upsert({
    where: { slug: 'spice-bazaar' },
    update: {},
    create: {
      ownerId: secondOwner.id,
      name: 'Spice Bazaar',
      slug: 'spice-bazaar',
      description: 'Fresh masalas, dry fruits and regional spices ground in small batches.',
      phone: '+919812345671',
      email: 'owner@spicebazaar.in',
      addressLine1: '5, Laxmi Road',
      city: 'Pune',
      state: 'Maharashtra',
      postalCode: '411030',
      latitude: 18.5133,
      longitude: 73.856,
      status: 'APPROVED',
      isVerified: true,
      upiId: 'spicebazaar@upi',
      upiName: 'Spice Bazaar',
      deliveryFee: 30,
      openingHours: {
        monday: { open: '09:00', close: '21:00' },
        tuesday: { open: '09:00', close: '21:00' },
        wednesday: { open: '09:00', close: '21:00' },
        thursday: { open: '09:00', close: '21:00' },
        friday: { open: '09:00', close: '21:00' },
        saturday: { open: '09:00', close: '22:00' },
        sunday: { open: '10:00', close: '20:00' },
      },
      categories: {
        create: [{ category: { connect: { slug: 'food' } } }, { category: { connect: { slug: 'grocery' } } }],
      },
    },
  });

  const catalogSeed = [
    {
      shopId: royal.id,
      categories: [
        { name: 'Ethnic wear', slug: 'ethnic-wear' },
        { name: 'Western wear', slug: 'western-wear' },
        { name: 'Accessories', slug: 'accessories' },
      ],
      products: [
        {
          name: 'Handloom Cotton Kurta',
          slug: 'handloom-cotton-kurta',
          categorySlug: 'ethnic-wear',
          description: 'Breathable handloom cotton with side slits. Everyday wear for warm days.',
          price: 899,
          compareAtPrice: 1299,
          stockQuantity: 24,
          taxPercent: 5,
          isFeatured: true,
        },
        {
          name: 'Block Print Dupatta',
          slug: 'block-print-dupatta',
          categorySlug: 'accessories',
          description: 'Hand block printed cotton dupatta, 2.2 metres, colour-fast dye.',
          price: 349,
          compareAtPrice: 499,
          stockQuantity: 40,
          taxPercent: 5,
        },
        {
          name: 'Linen Casual Shirt',
          slug: 'linen-casual-shirt',
          categorySlug: 'western-wear',
          description: 'Relaxed linen shirt with a soft collar and coconut buttons.',
          price: 1199,
          compareAtPrice: null,
          stockQuantity: 14,
          taxPercent: 5,
        },
        {
          name: 'Kolhapuri Leather Sandals',
          slug: 'kolhapuri-leather-sandals',
          categorySlug: 'accessories',
          description: 'Hand-stitched leather sandals made by a local artisan family.',
          price: 749,
          compareAtPrice: 999,
          stockQuantity: 9,
          taxPercent: 5,
        },
      ],
    },
    {
      shopId: spice.id,
      categories: [
        { name: 'Masalas', slug: 'masalas' },
        { name: 'Dry fruits', slug: 'dry-fruits' },
      ],
      products: [
        {
          name: 'Godha Masala Mix',
          slug: 'godha-masala-mix',
          categorySlug: 'masalas',
          description: 'Pune-style godha masala, ground weekly. 200 g pack.',
          price: 180,
          compareAtPrice: null,
          stockQuantity: 30,
          taxPercent: 5,
          isFeatured: true,
        },
        {
          name: 'Kashmiri Chilli Powder',
          slug: 'kashmiri-chilli-powder',
          categorySlug: 'masalas',
          description: 'Deep colour, mild heat. Stone ground in small batches. 250 g.',
          price: 240,
          compareAtPrice: 280,
          stockQuantity: 18,
          taxPercent: 5,
        },
        {
          name: 'Almonds (Mamra)',
          slug: 'almonds-mamra',
          categorySlug: 'dry-fruits',
          description: 'Premium mamra almonds, hand sorted. 500 g sealed pack.',
          price: 720,
          compareAtPrice: null,
          stockQuantity: 12,
          taxPercent: 5,
        },
      ],
    },
  ];

  for (const entry of catalogSeed) {
    for (const category of entry.categories) {
      await prisma.productCategory.upsert({
        where: { shopId_slug: { shopId: entry.shopId, slug: category.slug } },
        update: { name: category.name },
        create: { shopId: entry.shopId, name: category.name, slug: category.slug },
      });
    }

    for (const product of entry.products) {
      const category = await prisma.productCategory.findUniqueOrThrow({
        where: { shopId_slug: { shopId: entry.shopId, slug: product.categorySlug } },
      });
      const { categorySlug, ...data } = product;
      await prisma.product.upsert({
        where: { shopId_slug: { shopId: entry.shopId, slug: product.slug } },
        update: { price: data.price, stockQuantity: data.stockQuantity },
        create: { shopId: entry.shopId, categoryId: category.id, ...data },
      });
    }
  }

  const subscriptions = [
    { shopId: royal.id, planId: monthlyPlan.id, amount: 299, days: 24 },
    { shopId: spice.id, planId: monthlyPlan.id, amount: 299, days: 11 },
  ];

  for (const entry of subscriptions) {
    const startsAt = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
    await prisma.shopSubscription.upsert({
      where: { shopId: entry.shopId },
      update: {},
      create: {
        shopId: entry.shopId,
        planId: entry.planId,
        status: 'ACTIVE',
        billingCycle: 'MONTHLY',
        amount: entry.amount,
        startsAt,
        endsAt: new Date(Date.now() + entry.days * 24 * 60 * 60 * 1000),
        verifiedAt: startsAt,
        verifiedById: admin.id,
      },
    });
  }

  // Demo clinic with a doctor profile and open slots for the next few days.
  const doctor = await upsertUser({
    email: 'doctor@sunriseclinic.in',
    fullName: 'Dr. Ananya Rao',
    phone: '+919812345673',
    roles: ['CUSTOMER', 'SHOP_OWNER'],
    password: DEMO_PASSWORD,
  });

  const clinic = await prisma.shop.upsert({
    where: { slug: 'sunrise-clinic' },
    update: { kind: 'CLINIC' },
    create: {
      ownerId: doctor.id,
      kind: 'CLINIC',
      name: 'Sunrise Clinic',
      slug: 'sunrise-clinic',
      description: 'Family medicine clinic on FC Road. Same-day appointments for fever, diabetes and general check-ups.',
      phone: '+919812345673',
      email: 'doctor@sunriseclinic.in',
      addressLine1: '21, FC Road',
      city: 'Pune',
      state: 'Maharashtra',
      postalCode: '411004',
      latitude: 18.5236,
      longitude: 73.8416,
      status: 'APPROVED',
      isVerified: true,
      pickupEnabled: false,
      deliveryEnabled: false,
      upiId: 'sunriseclinic@upi',
      upiName: 'Sunrise Clinic',
      openingHours: {
        monday: { open: '10:00', close: '18:00' },
        tuesday: { open: '10:00', close: '18:00' },
        wednesday: { open: '10:00', close: '18:00' },
        thursday: { open: '10:00', close: '18:00' },
        friday: { open: '10:00', close: '18:00' },
        saturday: { open: '10:00', close: '14:00' },
        sunday: null,
      },
      categories: { create: [{ category: { connect: { slug: 'health' } } }] },
    },
  });

  // The demo clinic needs an active plan to stay listed and take bookings.
  const clinicStartsAt = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
  await prisma.shopSubscription.upsert({
    where: { shopId: clinic.id },
    update: {},
    create: {
      shopId: clinic.id,
      planId: monthlyPlan.id,
      status: 'ACTIVE',
      billingCycle: 'MONTHLY',
      amount: 299,
      startsAt: clinicStartsAt,
      endsAt: new Date(Date.now() + 24 * 24 * 60 * 60 * 1000),
      verifiedAt: clinicStartsAt,
      verifiedById: admin.id,
    },
  });

  await prisma.clinicProfile.upsert({
    where: { shopId: clinic.id },
    update: {},
    create: {
      shopId: clinic.id,
      doctorName: 'Dr. Ananya Rao',
      qualification: 'MBBS, MD (Internal Medicine)',
      specialty: 'General Physician',
      registrationNumber: 'MMC-2014-12345',
      bio: 'General physician with 10 years of clinic experience. Consultations for fever, infections, diabetes and yearly health checks.',
      consultationFee: 500,
      slotDurationMinutes: 15,
      isAcceptingBookings: true,
    },
  });

  const IST_MINUTES = 330;
  for (let offset = 1; offset <= 6; offset += 1) {
    const todayIst = new Date(Date.now() + IST_MINUTES * 60_000);
    const day = new Date(Date.UTC(todayIst.getUTCFullYear(), todayIst.getUTCMonth(), todayIst.getUTCDate() + offset));
    if (day.getUTCDay() === 0) continue;
    for (const [hour, minute] of [[10, 0], [10, 15], [10, 30], [17, 0], [17, 15]] as const) {
      const startMs = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) + (hour * 60 + minute - IST_MINUTES) * 60_000;
      if (startMs <= Date.now()) continue;
      const startsAt = new Date(startMs);
      await prisma.clinicSlot.upsert({
        where: { shopId_startsAt: { shopId: clinic.id, startsAt } },
        update: {},
        create: { shopId: clinic.id, startsAt, endsAt: new Date(startMs + 15 * 60_000), status: 'OPEN' },
      });
    }
  }

  // Demo salon: services with prices, UPI payment proof and open slots.
  const stylist = await upsertUser({
    email: 'stylist@glowsalon.in',
    fullName: 'Neha Kapoor',
    phone: '+919812345674',
    roles: ['CUSTOMER', 'SHOP_OWNER'],
    password: DEMO_PASSWORD,
  });

  const salon = await prisma.shop.upsert({
    where: { slug: 'glow-salon' },
    update: { kind: 'SALON', clinicProfile: { update: { paymentMode: 'UPI_PROOF' } } },
    create: {
      ownerId: stylist.id,
      kind: 'SALON',
      name: 'Glow Hair & Beauty Salon',
      slug: 'glow-salon',
      description: 'Haircuts, colour, beard styling and facials in Kothrud. Pick one or more services for one visit.',
      phone: '+919812345674',
      email: 'stylist@glowsalon.in',
      addressLine1: '11, Karve Road',
      city: 'Pune',
      state: 'Maharashtra',
      postalCode: '411004',
      latitude: 18.5185,
      longitude: 73.8396,
      status: 'APPROVED',
      isVerified: true,
      pickupEnabled: false,
      deliveryEnabled: false,
      upiId: 'glowsalon@upi',
      upiName: 'Glow Hair & Beauty Salon',
      openingHours: {
        monday: { open: '10:00', close: '20:00' },
        tuesday: { open: '10:00', close: '20:00' },
        wednesday: { open: '10:00', close: '20:00' },
        thursday: { open: '10:00', close: '20:00' },
        friday: { open: '10:00', close: '20:00' },
        saturday: { open: '09:00', close: '21:00' },
        sunday: { open: '10:00', close: '18:00' },
      },
      clinicProfile: {
        create: {
          doctorName: 'Neha Kapoor',
          qualification: 'Advanced hair styling',
          specialty: 'Hair & beauty',
          bio: 'Senior stylist with 8 years of salon experience. Haircuts, hair colour, beard styling and facials.',
          consultationFee: 0,
          slotDurationMinutes: 30,
          isAcceptingBookings: true,
          paymentMode: 'UPI_PROOF',
        },
      },
    },
  });

  const salonStartsAt = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
  await prisma.shopSubscription.upsert({
    where: { shopId: salon.id },
    update: {},
    create: {
      shopId: salon.id,
      planId: monthlyPlan.id,
      status: 'ACTIVE',
      billingCycle: 'MONTHLY',
      amount: 299,
      startsAt: salonStartsAt,
      endsAt: new Date(Date.now() + 24 * 24 * 60 * 60 * 1000),
      verifiedAt: salonStartsAt,
      verifiedById: admin.id,
    },
  });

  for (const service of [
    { name: 'Haircut', price: 350, durationMinutes: 30, sortOrder: 1 },
    { name: 'Beard trim', price: 150, durationMinutes: 15, sortOrder: 2 },
    { name: 'Hair colour', price: 1500, durationMinutes: 90, sortOrder: 3 },
    { name: 'Facial', price: 800, durationMinutes: 45, sortOrder: 4 },
  ]) {
    const existing = await prisma.bookingService.findFirst({ where: { shopId: salon.id, name: service.name } });
    if (!existing) await prisma.bookingService.create({ data: { shopId: salon.id, ...service } });
  }

  for (let offset = 1; offset <= 6; offset += 1) {
    const todayIst = new Date(Date.now() + IST_MINUTES * 60_000);
    const day = new Date(Date.UTC(todayIst.getUTCFullYear(), todayIst.getUTCMonth(), todayIst.getUTCDate() + offset));
    for (const [hour, minute] of [[11, 0], [12, 0], [16, 0], [17, 0], [18, 0]] as const) {
      const startMs = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) + (hour * 60 + minute - IST_MINUTES) * 60_000;
      if (startMs <= Date.now()) continue;
      const startsAt = new Date(startMs);
      await prisma.clinicSlot.upsert({
        where: { shopId_startsAt: { shopId: salon.id, startsAt } },
        update: {},
        create: { shopId: salon.id, startsAt, endsAt: new Date(startMs + 30 * 60_000), status: 'OPEN' },
      });
    }
  }

  console.log('Seed complete. Demo sign-ins (password: %s):', DEMO_PASSWORD);
  console.log('  Super admin : admin@dukaanhub.com');
  console.log('  Shop owner  : owner@royalfashion.in');
  console.log('  Doctor      : doctor@sunriseclinic.in');
  console.log('  Stylist     : stylist@glowsalon.in');
  console.log('  Customer    : customer@example.com');
  console.log('Plans: Monthly plan Rs 299/month, Yearly plan Rs 3000/year');
  console.log('Catalogue:');
  console.log('  Royal Fashion : 3 categories, 4 products');
  console.log('  Spice Bazaar  : 2 categories, 3 products');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
