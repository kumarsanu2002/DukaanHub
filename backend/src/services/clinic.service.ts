import { Prisma, type BookingPaymentMode, type BookingStatus, type ShopKind } from '@prisma/client';
import { AppError } from '../lib/errors';
import { buildPaginationMeta } from '../lib/http';
import { prisma } from '../lib/prisma';
import { isPlanUsable, publicShopWhere } from '../lib/shopVisibility';
import { emitToShop } from '../lib/realtime';
import { uniqueShopSlug } from '../lib/slug';
import { recordAudit } from './audit.service';
import { notificationService } from './notification.service';
import { shopService } from './shop.service';
import type {
  BookingListQuery,
  BookingPaymentProofInput,
  CreateBookingInput,
  CreateClinicInput,
  CreateSalonInput,
  CreateServiceInput,
  CreateSlotInput,
  GenerateSlotsInput,
  OwnerBookingListQuery,
  PublicClinicQuery,
  SlotListQuery,
  UpdateBookingStatusInput,
  UpdateClinicProfileInput,
  UpdateServiceInput,
  UpdateSlotInput,
} from '../validators/clinic.schema';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_SLOTS_AHEAD_DAYS = 180;
const MAX_GENERATED_SLOTS = 500;

/** Shop kinds that carry a booking profile, time slots and bookings. */
const BOOKING_KINDS: ShopKind[] = ['CLINIC', 'SALON'];

const clinicInclude = { clinicProfile: true } satisfies Prisma.ShopInclude;
type ClinicShop = Prisma.ShopGetPayload<{ include: typeof clinicInclude }>;

const slotInclude = {
  bookings: {
    select: { id: true, bookingNumber: true, patientName: true, status: true },
    orderBy: { createdAt: 'desc' },
  },
} satisfies Prisma.ClinicSlotInclude;
type ClinicSlotWithBooking = Prisma.ClinicSlotGetPayload<{ include: typeof slotInclude }>;

const bookingInclude = {
  shop: {
    select: {
      id: true,
      name: true,
      slug: true,
      kind: true,
      logoUrl: true,
      city: true,
      addressLine1: true,
      phone: true,
      upiId: true,
      upiName: true,
    },
  },
  patient: { select: { id: true, fullName: true, email: true } },
  slot: { select: { note: true } },
  items: { orderBy: { name: 'asc' } },
} satisfies Prisma.BookingInclude;
type BookingWithRelations = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

const bookingServiceSelect = {
  id: true,
  name: true,
  price: true,
  durationMinutes: true,
  isActive: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.BookingServiceSelect;
type BookingServiceRow = Prisma.BookingServiceGetPayload<{ select: typeof bookingServiceSelect }>;

const bookingTransitions: Record<BookingStatus, BookingStatus[]> = {
  PENDING: ['CONFIRMED', 'REJECTED', 'CANCELLED'],
  CONFIRMED: ['COMPLETED', 'CANCELLED', 'NO_SHOW'],
  COMPLETED: [],
  CANCELLED: [],
  REJECTED: [],
  NO_SHOW: [],
};

const statusLabel: Record<BookingStatus, string> = {
  PENDING: 'waiting for the business',
  CONFIRMED: 'confirmed',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  REJECTED: 'declined',
  NO_SHOW: 'marked as missed',
};

function bookingDashboardUrl(kind: ShopKind) {
  return kind === 'SALON' ? '/dashboard/salon' : '/dashboard/clinic';
}

function serializeService(service: BookingServiceRow) {
  return {
    id: service.id,
    name: service.name,
    price: Number(service.price),
    durationMinutes: service.durationMinutes,
    isActive: service.isActive,
    sortOrder: service.sortOrder,
    createdAt: service.createdAt,
    updatedAt: service.updatedAt,
  };
}

function serializeClinic(shop: ClinicShop) {
  const profile = shop.clinicProfile;
  return {
    id: shop.id,
    kind: shop.kind,
    name: shop.name,
    slug: shop.slug,
    status: shop.status,
    description: shop.description,
    logoUrl: shop.logoUrl,
    bannerUrl: shop.bannerUrl,
    phone: shop.phone,
    email: shop.email,
    addressLine1: shop.addressLine1,
    addressLine2: shop.addressLine2,
    city: shop.city,
    state: shop.state,
    postalCode: shop.postalCode,
    latitude: shop.latitude !== null ? Number(shop.latitude) : null,
    longitude: shop.longitude !== null ? Number(shop.longitude) : null,
    upiId: shop.upiId,
    openingHours: shop.openingHours,
    isFeatured: shop.isFeatured,
    isVerified: shop.isVerified,
    ratingAvg: Number(shop.ratingAvg),
    ratingCount: shop.ratingCount,
    createdAt: shop.createdAt,
    profile: profile
      ? {
          doctorName: profile.doctorName,
          qualification: profile.qualification,
          specialty: profile.specialty,
          registrationNumber: profile.registrationNumber,
          bio: profile.bio,
          consultationFee: Number(profile.consultationFee),
          slotDurationMinutes: profile.slotDurationMinutes,
          isAcceptingBookings: profile.isAcceptingBookings,
          paymentMode: profile.paymentMode,
        }
      : null,
  };
}

function serializeSlot(slot: ClinicSlotWithBooking) {
  // A reopened slot keeps its cancelled booking rows. Show only the live one.
  const active = slot.bookings.find((entry) => entry.status !== 'CANCELLED' && entry.status !== 'REJECTED');
  return {
    id: slot.id,
    startsAt: slot.startsAt,
    endsAt: slot.endsAt,
    status: slot.status,
    note: slot.note,
    createdAt: slot.createdAt,
    updatedAt: slot.updatedAt,
    booking: active ?? null,
  };
}

function serializeBooking(booking: BookingWithRelations) {
  return {
    id: booking.id,
    bookingNumber: booking.bookingNumber,
    status: booking.status,
    patientName: booking.patientName,
    patientPhone: booking.patientPhone,
    reason: booking.reason,
    fee: Number(booking.fee),
    doctorName: booking.doctorName,
    specialty: booking.specialty,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    slotNote: booking.slot.note,
    clinicNote: booking.clinicNote,
    cancelReason: booking.cancelReason,
    paymentMode: booking.paymentMode,
    paymentStatus: booking.paymentStatus,
    paymentRef: booking.paymentRef,
    paymentProofUrl: booking.paymentProofUrl,
    paymentSubmittedAt: booking.paymentSubmittedAt,
    paymentVerifiedAt: booking.paymentVerifiedAt,
    paymentRejectionReason: booking.paymentRejectionReason,
    items: booking.items.map((item) => ({
      id: item.id,
      serviceId: item.serviceId,
      name: item.name,
      price: Number(item.price),
      durationMinutes: item.durationMinutes,
    })),
    totalDurationMinutes: booking.items.reduce((sum, item) => sum + item.durationMinutes, 0),
    bookedAt: booking.bookedAt,
    confirmedAt: booking.confirmedAt,
    completedAt: booking.completedAt,
    cancelledAt: booking.cancelledAt,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
    canCancel: ['PENDING', 'CONFIRMED'].includes(booking.status) && booking.startsAt.getTime() > Date.now(),
    clinic: booking.shop,
    patient: booking.patient,
  };
}

function dateRangeFilter(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: new Date(`${from}T00:00:00.000Z`) } : {}),
    ...(to ? { lte: new Date(`${to}T23:59:59.999Z`) } : {}),
  };
}

function parseTime(value: string) {
  const [hours, minutes] = value.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

async function nextBookingNumber(tx: Prisma.TransactionClient) {
  const now = new Date();
  const stamp = [now.getFullYear().toString().slice(2), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('');
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = `BK-${stamp}-${Math.floor(1000 + Math.random() * 9000)}`;
    const clash = await tx.booking.findUnique({ where: { bookingNumber: candidate }, select: { id: true } });
    if (!clash) return candidate;
  }
  throw AppError.conflict('Could not create a booking number. Please try again.');
}

/**
 * Resolves the signed-in user's booking profile. Staff must hold an accepted
 * MANAGER membership. A shop that is not a clinic or salon is hidden with 404.
 */
async function requireClinicTeam(userId: string, kinds: ShopKind[] = BOOKING_KINDS) {
  const access = await shopService.requireShopRole(userId, ['MANAGER']);
  if (!kinds.includes(access.shop.kind)) throw AppError.notFound('Booking profile not found');
  const shop = await prisma.shop.findUniqueOrThrow({ where: { id: access.shop.id }, include: clinicInclude });
  return { access, shop };
}

/** Only the owner may change the booking profile. */
async function requireOwnedClinic(userId: string) {
  const access = await shopService.getAccessibleShop(userId);
  if (!access.isOwner) throw AppError.forbidden('Only the owner can change the profile');
  if (!BOOKING_KINDS.includes(access.shop.kind)) throw AppError.notFound('Booking profile not found');
  const shop = await prisma.shop.findUniqueOrThrow({ where: { id: access.shop.id }, include: clinicInclude });
  return { access, shop };
}

/** Only a salon owner may manage the salon service list. */
async function requireOwnedSalon(userId: string) {
  const access = await shopService.getAccessibleShop(userId);
  if (!access.isOwner) throw AppError.forbidden('Only the salon owner can change salon services');
  if (access.shop.kind !== 'SALON') throw AppError.notFound('Salon profile not found');
  const shop = await prisma.shop.findUniqueOrThrow({ where: { id: access.shop.id }, include: clinicInclude });
  return { access, shop };
}

async function loadBooking(bookingId: string) {
  return prisma.booking.findUniqueOrThrow({ where: { id: bookingId }, include: bookingInclude });
}

export const clinicService = {
  /**
   * Registers a clinic or salon as a new PENDING shop. The owner comes from the
   * session. A salon keeps its UPI collection mode on the profile.
   */
  async register(
    userId: string,
    input: CreateClinicInput | CreateSalonInput,
    context: { ip?: string; userAgent?: string },
    kind: ShopKind = 'CLINIC',
  ) {
    const existing = await prisma.shop.findFirst({ where: { ownerId: userId, deletedAt: null }, select: { id: true } });
    if (existing) throw AppError.conflict('You already have a shop, clinic or salon on DukaanHub');

    const paymentMode: BookingPaymentMode =
      kind === 'SALON' ? ((input as CreateSalonInput).paymentMode ?? 'PAY_AT_VENUE') : 'PAY_AT_VENUE';
    const slug = await uniqueShopSlug(input.name);
    const clinic = await prisma.shop.create({
      data: {
        ownerId: userId,
        kind,
        name: input.name,
        slug,
        description: input.description ?? null,
        phone: input.phone,
        email: input.email ?? null,
        addressLine1: input.addressLine1,
        addressLine2: input.addressLine2 ?? null,
        city: input.city,
        state: input.state ?? null,
        postalCode: input.postalCode ?? null,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        upiId: input.upiId ?? null,
        upiName: input.upiName ?? input.name,
        logoUrl: input.logoUrl ?? null,
        bannerUrl: input.bannerUrl ?? null,
        pickupEnabled: false,
        deliveryEnabled: false,
        openingHours: input.openingHours ?? Prisma.DbNull,
        status: 'PENDING',
        clinicProfile: {
          create: {
            doctorName: input.doctorName,
            qualification: input.qualification ?? null,
            specialty: input.specialty,
            registrationNumber: input.registrationNumber ?? null,
            bio: input.bio ?? null,
            consultationFee: input.consultationFee,
            slotDurationMinutes: input.slotDurationMinutes,
            paymentMode,
          },
        },
      },
      include: clinicInclude,
    });

    await recordAudit({
      actorId: userId,
      shopId: clinic.id,
      action: kind === 'SALON' ? 'salon.register' : 'clinic.register',
      entityType: 'Shop',
      entityId: clinic.id,
      metadata: { slug: clinic.slug, doctorName: input.doctorName, specialty: input.specialty },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return serializeClinic(clinic);
  },

  /** Public list of approved clinics or salons. Pending and suspended ones stay hidden. */
  async listPublic(query: PublicClinicQuery, kind: ShopKind = 'CLINIC') {
    const where: Prisma.ShopWhereInput = publicShopWhere({
      kind,
      ...(query.city ? { city: { equals: query.city, mode: 'insensitive' } } : {}),
      ...(query.specialty
        ? { clinicProfile: { is: { specialty: { contains: query.specialty, mode: 'insensitive' } } } }
        : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: 'insensitive' } },
              { description: { contains: query.q, mode: 'insensitive' } },
              { city: { contains: query.q, mode: 'insensitive' } },
              { clinicProfile: { is: { doctorName: { contains: query.q, mode: 'insensitive' } } } },
              { clinicProfile: { is: { specialty: { contains: query.q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    });

    const [total, shops] = await Promise.all([
      prisma.shop.count({ where }),
      prisma.shop.findMany({
        where,
        include: clinicInclude,
        orderBy: [{ isFeatured: 'desc' }, { ratingAvg: 'desc' }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
      }),
    ]);

    return {
      items: shops.map((shop) => {
        const base = serializeClinic(shop);
        // The list card shows a starting price for salons.
        return base;
      }),
      pagination: buildPaginationMeta(query.page, query.perPage, total),
    };
  },

  /** Public booking page: profile, open slots in the next days and salon services. */
  async getPublic(slug: string, query: { days: number }, kind: ShopKind = 'CLINIC') {
    const clinic = await prisma.shop.findFirst({
      where: publicShopWhere({ slug, kind }),
      include: clinicInclude,
    });
    if (!clinic) throw AppError.notFound(kind === 'SALON' ? 'Salon not found' : 'Clinic not found');

    const now = new Date();
    const [slots, services] = await Promise.all([
      prisma.clinicSlot.findMany({
        where: { shopId: clinic.id, status: 'OPEN', startsAt: { gte: now, lte: new Date(now.getTime() + query.days * DAY_MS) } },
        orderBy: { startsAt: 'asc' },
        select: { id: true, startsAt: true, endsAt: true, note: true },
      }),
      kind === 'SALON'
        ? prisma.bookingService.findMany({
            where: { shopId: clinic.id, isActive: true },
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
            select: { id: true, name: true, price: true, durationMinutes: true },
          })
        : Promise.resolve([]),
    ]);

    return {
      clinic: serializeClinic(clinic),
      isAcceptingBookings: clinic.clinicProfile?.isAcceptingBookings ?? false,
      slots,
      services: services.map((service) => ({
        id: service.id,
        name: service.name,
        price: Number(service.price),
        durationMinutes: service.durationMinutes,
      })),
    };
  },

  async getMine(userId: string) {
    const { shop } = await requireClinicTeam(userId);
    return serializeClinic(shop);
  },

  async updateProfile(userId: string, input: UpdateClinicProfileInput, context: { ip?: string; userAgent?: string }) {
    const { shop } = await requireOwnedClinic(userId);
    const isSalon = shop.kind === 'SALON';

    const scalarKeys = [
      'doctorName',
      'qualification',
      'specialty',
      'registrationNumber',
      'bio',
      'consultationFee',
      'slotDurationMinutes',
      'isAcceptingBookings',
    ] as const;
    const data: Prisma.ClinicProfileUpdateInput = {};
    for (const key of scalarKeys) {
      if (input[key] !== undefined) (data as Record<string, unknown>)[key] = input[key];
    }

    if (input.paymentMode !== undefined) {
      if (!isSalon && input.paymentMode !== 'PAY_AT_VENUE') {
        throw AppError.badRequest('Clinics always collect the fee at the clinic');
      }
      data.paymentMode = input.paymentMode;
    }

    // A salon that asks for UPI proof must have a UPI ID the customer can pay.
    const nextPaymentMode = isSalon ? (input.paymentMode ?? shop.clinicProfile?.paymentMode ?? 'PAY_AT_VENUE') : 'PAY_AT_VENUE';
    const nextUpiId = input.upiId !== undefined ? input.upiId : shop.upiId;
    if (input.paymentMode === 'UPI_PROOF' || shop.clinicProfile?.paymentMode === 'UPI_PROOF') {
      if (nextPaymentMode === 'UPI_PROOF' && !nextUpiId) {
        throw AppError.badRequest('Add a UPI ID so customers can pay you');
      }
    }

    const shopData: Prisma.ShopUpdateInput = {};
    if (input.upiId !== undefined) shopData.upiId = input.upiId;
    if (input.upiName !== undefined) shopData.upiName = input.upiName;

    const existing = shop.clinicProfile;
    if (existing) {
      await prisma.clinicProfile.update({ where: { shopId: shop.id }, data });
    } else {
      if (!input.doctorName || !input.specialty) {
        throw AppError.badRequest(
          isSalon
            ? 'Enter the stylist name and service type to complete the salon profile'
            : 'Enter the doctor name and specialty to complete the clinic profile',
        );
      }
      await prisma.clinicProfile.create({
        data: {
          shopId: shop.id,
          doctorName: input.doctorName,
          specialty: input.specialty,
          qualification: input.qualification ?? null,
          registrationNumber: input.registrationNumber ?? null,
          bio: input.bio ?? null,
          consultationFee: input.consultationFee ?? 0,
          slotDurationMinutes: input.slotDurationMinutes ?? (isSalon ? 30 : 15),
          isAcceptingBookings: input.isAcceptingBookings ?? true,
          paymentMode: isSalon ? (input.paymentMode ?? 'PAY_AT_VENUE') : 'PAY_AT_VENUE',
        },
      });
    }
    if (Object.keys(shopData).length > 0) {
      await prisma.shop.update({ where: { id: shop.id }, data: shopData });
    }

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: isSalon ? 'salon.profile.update' : 'clinic.profile.update',
      entityType: 'ClinicProfile',
      entityId: shop.id,
      metadata: { fields: Object.keys(input) },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    const updated = await prisma.shop.findUniqueOrThrow({ where: { id: shop.id }, include: clinicInclude });
    return serializeClinic(updated);
  },

  // -------------------------------------------------------------------------
  // Salon services
  // -------------------------------------------------------------------------

  async listServices(userId: string) {
    const { shop } = await requireClinicTeam(userId, ['SALON']);
    const services = await prisma.bookingService.findMany({
      where: { shopId: shop.id },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: bookingServiceSelect,
    });
    return services.map(serializeService);
  },

  async createService(userId: string, input: CreateServiceInput, context: { ip?: string; userAgent?: string }) {
    const { shop } = await requireOwnedSalon(userId);
    const created = await prisma.bookingService.create({
      data: {
        shopId: shop.id,
        name: input.name,
        price: input.price,
        durationMinutes: input.durationMinutes,
        sortOrder: input.sortOrder ?? 0,
        isActive: input.isActive ?? true,
      },
      select: bookingServiceSelect,
    });
    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'salon.service.create',
      entityType: 'BookingService',
      entityId: created.id,
      metadata: { name: created.name, price: Number(created.price) },
      ip: context.ip,
      userAgent: context.userAgent,
    });
    return serializeService(created);
  },

  async updateService(
    userId: string,
    serviceId: string,
    input: UpdateServiceInput,
    context: { ip?: string; userAgent?: string },
  ) {
    const { shop } = await requireOwnedSalon(userId);
    const service = await prisma.bookingService.findFirst({ where: { id: serviceId, shopId: shop.id } });
    if (!service) throw AppError.notFound('Service not found');

    const data: Prisma.BookingServiceUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.price !== undefined) data.price = input.price;
    if (input.durationMinutes !== undefined) data.durationMinutes = input.durationMinutes;
    if (input.sortOrder !== undefined) data.sortOrder = input.sortOrder;
    if (input.isActive !== undefined) data.isActive = input.isActive;
    if (Object.keys(data).length === 0) return serializeService(service);

    const updated = await prisma.bookingService.update({ where: { id: service.id }, data, select: bookingServiceSelect });
    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'salon.service.update',
      entityType: 'BookingService',
      entityId: service.id,
      metadata: { fields: Object.keys(input) },
      ip: context.ip,
      userAgent: context.userAgent,
    });
    return serializeService(updated);
  },

  async deleteService(userId: string, serviceId: string, context: { ip?: string; userAgent?: string }) {
    const { shop } = await requireOwnedSalon(userId);
    const service = await prisma.bookingService.findFirst({ where: { id: serviceId, shopId: shop.id } });
    if (!service) throw AppError.notFound('Service not found');

    // Past bookings keep their own name, price and duration snapshot.
    await prisma.bookingService.delete({ where: { id: service.id } });
    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'salon.service.delete',
      entityType: 'BookingService',
      entityId: service.id,
      metadata: { name: service.name },
      ip: context.ip,
      userAgent: context.userAgent,
    });
    return { deleted: true };
  },

  // -------------------------------------------------------------------------
  // Slots
  // -------------------------------------------------------------------------

  async listSlots(userId: string, query: SlotListQuery) {
    const { shop } = await requireClinicTeam(userId);
    const where: Prisma.ClinicSlotWhereInput = {
      shopId: shop.id,
      ...(query.status ? { status: query.status } : {}),
      ...(dateRangeFilter(query.from, query.to) ? { startsAt: dateRangeFilter(query.from, query.to) } : {}),
    };

    const [total, rows] = await Promise.all([
      prisma.clinicSlot.count({ where }),
      prisma.clinicSlot.findMany({
        where,
        include: slotInclude,
        orderBy: { startsAt: 'asc' },
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
      }),
    ]);

    return { items: rows.map(serializeSlot), pagination: buildPaginationMeta(query.page, query.perPage, total) };
  },

  /** Creates one open slot for the signed-in user's clinic or salon. Overlaps are refused. */
  async createSlot(userId: string, input: CreateSlotInput, context: { ip?: string; userAgent?: string }) {
    const { shop } = await requireClinicTeam(userId);
    const startsAt = new Date(input.startsAt);
    if (Number.isNaN(startsAt.getTime())) throw AppError.badRequest('Enter a valid start date and time');
    const duration = input.durationMinutes ?? shop.clinicProfile?.slotDurationMinutes ?? 15;
    const endsAt = new Date(startsAt.getTime() + duration * 60_000);
    const now = Date.now();

    if (startsAt.getTime() <= now) throw AppError.badRequest('Choose a start time in the future');
    if (startsAt.getTime() > now + MAX_SLOTS_AHEAD_DAYS * DAY_MS) {
      throw AppError.badRequest(`Choose a start time within the next ${MAX_SLOTS_AHEAD_DAYS} days`);
    }

    const created = await prisma.$transaction(async (tx) => {
      const overlap = await tx.clinicSlot.findFirst({
        where: { shopId: shop.id, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
        select: { id: true },
      });
      if (overlap) throw AppError.conflict('This time overlaps another slot');
      return tx.clinicSlot.create({
        data: { shopId: shop.id, startsAt, endsAt, status: 'OPEN', note: input.note ?? null },
        include: slotInclude,
      });
    });

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'clinic.slot.create',
      entityType: 'ClinicSlot',
      entityId: created.id,
      metadata: { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return serializeSlot(created);
  },

  /**
   * Builds open slots for a date range on chosen weekdays. Times are read on
   * the business clock (timezoneOffsetMinutes east of UTC). Past times and
   * slots that overlap an existing slot are skipped.
   */
  async generateSlots(userId: string, input: GenerateSlotsInput, context: { ip?: string; userAgent?: string }) {
    const { shop } = await requireClinicTeam(userId);
    const fromUtc = Date.parse(`${input.fromDate}T00:00:00Z`);
    const toUtc = Date.parse(`${input.toDate}T00:00:00Z`);
    if (!Number.isFinite(fromUtc) || !Number.isFinite(toUtc)) throw AppError.badRequest('Enter valid dates');

    const startMinutes = parseTime(input.startTime);
    const endMinutes = parseTime(input.endTime);
    const duration = input.slotDurationMinutes;
    const step = duration + input.breakMinutes;
    const now = Date.now();
    const latest = now + MAX_SLOTS_AHEAD_DAYS * DAY_MS;

    const planned: Array<{ startsAt: Date; endsAt: Date }> = [];
    const dayCount = Math.floor((toUtc - fromUtc) / DAY_MS) + 1;
    for (let dayIndex = 0; dayIndex < dayCount; dayIndex += 1) {
      const day = new Date(fromUtc + dayIndex * DAY_MS);
      if (!input.weekdays.includes(day.getUTCDay())) continue;
      for (let minute = startMinutes; minute + duration <= endMinutes; minute += step) {
        const startMs = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) + (minute - input.timezoneOffsetMinutes) * 60_000;
        const endMs = startMs + duration * 60_000;
        if (startMs <= now || startMs > latest) continue;
        planned.push({ startsAt: new Date(startMs), endsAt: new Date(endMs) });
      }
    }

    if (planned.length === 0) {
      return { created: 0, skipped: 0, fromDate: input.fromDate, toDate: input.toDate };
    }
    if (planned.length > MAX_GENERATED_SLOTS) {
      throw AppError.badRequest(`This would create more than ${MAX_GENERATED_SLOTS} slots. Use a shorter date range or fewer weekdays.`);
    }

    const rangeStart = planned[0]!.startsAt;
    const rangeEnd = planned[planned.length - 1]!.endsAt;
    const existing = await prisma.clinicSlot.findMany({
      where: { shopId: shop.id, startsAt: { lt: rangeEnd }, endsAt: { gt: rangeStart } },
      select: { startsAt: true, endsAt: true },
    });

    const fresh = planned.filter(
      (candidate) => !existing.some((slot) => slot.startsAt < candidate.endsAt && slot.endsAt > candidate.startsAt),
    );

    const result = await prisma.clinicSlot.createMany({
      data: fresh.map((slot) => ({
        shopId: shop.id,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        status: 'OPEN' as const,
        note: input.note ?? null,
      })),
      skipDuplicates: true,
    });

    const skipped = planned.length - result.count;
    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'clinic.slot.generate',
      entityType: 'ClinicSlot',
      metadata: { fromDate: input.fromDate, toDate: input.toDate, created: result.count, skipped },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return { created: result.count, skipped, fromDate: input.fromDate, toDate: input.toDate };
  },

  /** Blocks or unblocks an open slot. A booked slot cannot change state. */
  async updateSlot(userId: string, slotId: string, input: UpdateSlotInput, context: { ip?: string; userAgent?: string }) {
    const { shop } = await requireClinicTeam(userId);
    const slot = await prisma.clinicSlot.findFirst({ where: { id: slotId, shopId: shop.id }, include: slotInclude });
    if (!slot) throw AppError.notFound('Slot not found');

    const data: Prisma.ClinicSlotUpdateInput = {};
    if (input.note !== undefined) data.note = input.note;
    if (input.status !== undefined) {
      if (slot.status === 'BOOKED') throw AppError.badRequest('Cancel the booking before you change this slot');
      data.status = input.status;
    }
    if (Object.keys(data).length === 0) return serializeSlot(slot);

    const updated = await prisma.clinicSlot.update({ where: { id: slot.id }, data, include: slotInclude });

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'clinic.slot.update',
      entityType: 'ClinicSlot',
      entityId: slot.id,
      metadata: { status: updated.status, note: updated.note },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return serializeSlot(updated);
  },

  async deleteSlot(userId: string, slotId: string, context: { ip?: string; userAgent?: string }) {
    const { shop } = await requireClinicTeam(userId);
    const slot = await prisma.clinicSlot.findFirst({ where: { id: slotId, shopId: shop.id }, include: slotInclude });
    if (!slot) throw AppError.notFound('Slot not found');
    if (slot.status === 'BOOKED' || slot.bookings.length > 0) {
      throw AppError.conflict('This slot has a booking. Block it instead of deleting it.');
    }

    await prisma.clinicSlot.delete({ where: { id: slot.id } });
    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'clinic.slot.delete',
      entityType: 'ClinicSlot',
      entityId: slot.id,
      metadata: { startsAt: slot.startsAt.toISOString() },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return { deleted: true };
  },

  // -------------------------------------------------------------------------
  // Bookings
  // -------------------------------------------------------------------------

  async listOwnerBookings(userId: string, query: OwnerBookingListQuery) {
    const { shop } = await requireClinicTeam(userId);
    const where: Prisma.BookingWhereInput = {
      shopId: shop.id,
      ...(query.status ? { status: query.status } : {}),
      ...(dateRangeFilter(query.from, query.to) ? { startsAt: dateRangeFilter(query.from, query.to) } : {}),
    };

    const [total, rows] = await Promise.all([
      prisma.booking.count({ where }),
      prisma.booking.findMany({
        where,
        include: bookingInclude,
        orderBy: { startsAt: 'desc' },
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
      }),
    ]);

    return {
      items: rows.map(serializeBooking),
      pagination: buildPaginationMeta(query.page, query.perPage, total),
    };
  },

  async getOwnerBooking(userId: string, bookingId: string) {
    const { shop } = await requireClinicTeam(userId);
    const booking = await prisma.booking.findFirst({ where: { id: bookingId, shopId: shop.id }, include: bookingInclude });
    if (!booking) throw AppError.notFound('Booking not found');
    return serializeBooking(booking);
  },

  /** Moves a booking through the flow. Cancel or reject reopens a future slot. */
  async updateBookingStatus(
    userId: string,
    bookingId: string,
    input: UpdateBookingStatusInput,
    context: { ip?: string; userAgent?: string },
  ) {
    const { shop } = await requireClinicTeam(userId);
    const booking = await prisma.booking.findFirst({ where: { id: bookingId, shopId: shop.id }, include: bookingInclude });
    if (!booking) throw AppError.notFound('Booking not found');

    const next = input.status;
    if (!bookingTransitions[booking.status].includes(next)) {
      throw AppError.badRequest(
        `A booking that is ${statusLabel[booking.status]} cannot change to ${statusLabel[next]}`,
      );
    }
    if (
      next === 'CONFIRMED' &&
      booking.paymentMode === 'UPI_PROOF' &&
      booking.paymentStatus !== 'PAID'
    ) {
      throw AppError.badRequest('Check and accept the UPI payment before you confirm this booking');
    }
    const reason = input.reason?.trim() || null;
    if ((next === 'REJECTED' || next === 'CANCELLED') && !reason) {
      throw AppError.badRequest('Say why this appointment is cancelled');
    }

    await prisma.$transaction(async (tx) => {
      await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: next,
          ...(input.note !== undefined ? { clinicNote: input.note } : {}),
          ...(next === 'CONFIRMED' ? { confirmedAt: new Date() } : {}),
          ...(next === 'COMPLETED' ? { completedAt: new Date() } : {}),
          ...(next === 'CANCELLED' || next === 'REJECTED' ? { cancelledAt: new Date(), cancelReason: reason } : {}),
        },
      });
      if (next === 'CANCELLED' || next === 'REJECTED') {
        await tx.clinicSlot.updateMany({ where: { id: booking.slotId, status: 'BOOKED' }, data: { status: 'OPEN' } });
      }
    });

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'booking.status',
      entityType: 'Booking',
      entityId: booking.id,
      metadata: { from: booking.status, to: next },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    const titles: Record<Exclude<BookingStatus, 'PENDING'>, string> = {
      CONFIRMED: 'Appointment confirmed',
      COMPLETED: 'Appointment completed',
      CANCELLED: 'Appointment cancelled',
      REJECTED: 'Appointment request declined',
      NO_SHOW: 'Appointment marked as missed',
    };
    const title = titles[next as Exclude<BookingStatus, 'PENDING'>];
    await notificationService.notify({
      userIds: [booking.patientId],
      type: `booking.${next.toLowerCase()}`,
      title,
      body:
        next === 'CANCELLED' || next === 'REJECTED'
          ? `${booking.doctorName} at ${booking.shop.name}: ${reason} (${booking.bookingNumber})`
          : `${booking.doctorName} at ${booking.shop.name} · ${booking.bookingNumber}`,
      data: { bookingId: booking.id, shopId: shop.id },
      push: { title, body: `${booking.bookingNumber} · ${booking.shop.name}`, url: '/bookings' },
    });
    emitToShop(shop.id, 'booking:update', { bookingId: booking.id, status: next });

    return serializeBooking(await loadBooking(booking.id));
  },

  /**
   * Reserves one open slot for the signed-in customer. A salon booking also
   * carries the chosen services; the fee is the sum of their prices. The slot
   * is claimed with a conditional update inside a transaction, so two people
   * cannot both take the same slot.
   */
  async createBooking(userId: string, input: CreateBookingInput, context: { ip?: string; userAgent?: string }) {
    const bookingId = await prisma.$transaction(async (tx) => {
      const slot = await tx.clinicSlot.findUnique({
        where: { id: input.slotId },
        include: {
          shop: {
            select: {
              id: true,
              name: true,
              kind: true,
              status: true,
              deletedAt: true,
              subscription: { select: { status: true, endsAt: true, graceEndsAt: true } },
              clinicProfile: true,
            },
          },
        },
      });
      if (
        !slot ||
        !BOOKING_KINDS.includes(slot.shop.kind) ||
        slot.shop.deletedAt ||
        slot.shop.status !== 'APPROVED' ||
        !isPlanUsable(slot.shop.subscription)
      ) {
        throw AppError.notFound('This slot is not available');
      }
      const profile = slot.shop.clinicProfile;
      if (!profile) throw AppError.notFound('This slot is not available');
      if (!profile.isAcceptingBookings) {
        throw AppError.badRequest(
          slot.shop.kind === 'SALON'
            ? 'This salon is not accepting bookings right now'
            : 'This clinic is not accepting bookings right now',
        );
      }
      if (slot.startsAt.getTime() <= Date.now()) throw AppError.badRequest('This slot is in the past');
      if (slot.status !== 'OPEN') throw AppError.conflict('This slot is no longer available');

      // Salons pick one or more active services. The total comes from prices.
      const serviceIds = [...new Set(input.serviceIds ?? [])];
      let items: Array<{ serviceId: string; name: string; price: Prisma.Decimal; durationMinutes: number }> = [];
      let fee: number | Prisma.Decimal = profile.consultationFee;
      if (slot.shop.kind === 'SALON') {
        if (serviceIds.length === 0) throw AppError.badRequest('Pick at least one service');
        const services = await tx.bookingService.findMany({
          where: { shopId: slot.shop.id, id: { in: serviceIds }, isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        });
        if (services.length !== serviceIds.length) {
          throw AppError.badRequest('One or more services are no longer available');
        }
        fee = services.reduce((sum, service) => sum + Number(service.price), 0);
        items = services.map((service) => ({
          serviceId: service.id,
          name: service.name,
          price: service.price,
          durationMinutes: service.durationMinutes,
        }));
      } else if (serviceIds.length > 0) {
        throw AppError.badRequest('This clinic does not use a service list');
      }

      const claimed = await tx.clinicSlot.updateMany({
        where: { id: slot.id, status: 'OPEN' },
        data: { status: 'BOOKED' },
      });
      if (claimed.count === 0) throw AppError.conflict('This slot is no longer available');

      const bookingNumber = await nextBookingNumber(tx);
      const created = await tx.booking.create({
        data: {
          bookingNumber,
          shopId: slot.shop.id,
          slotId: slot.id,
          patientId: userId,
          patientName: input.patientName,
          patientPhone: input.patientPhone,
          reason: input.reason ?? null,
          fee,
          doctorName: profile.doctorName,
          specialty: profile.specialty,
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
          paymentMode: slot.shop.kind === 'SALON' ? profile.paymentMode : 'PAY_AT_VENUE',
          ...(items.length > 0 ? { items: { create: items } } : {}),
        },
        select: { id: true },
      });
      return created.id;
    });

    const booking = await loadBooking(bookingId);
    const kind = booking.shop.kind;

    await recordAudit({
      actorId: userId,
      shopId: booking.shopId,
      action: 'booking.create',
      entityType: 'Booking',
      entityId: booking.id,
      metadata: { bookingNumber: booking.bookingNumber, slotId: booking.slotId },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    await notificationService.notify({
      userIds: await notificationService.shopRecipients(booking.shopId),
      type: 'booking.new',
      title: 'New appointment request',
      body: `${booking.patientName} · ${booking.bookingNumber} · ${booking.doctorName}`,
      data: { bookingId: booking.id, shopId: booking.shopId },
      push: {
        title: 'New appointment request',
        body: `${booking.patientName} · ${booking.bookingNumber}`,
        url: bookingDashboardUrl(kind),
      },
    });
    emitToShop(booking.shopId, 'booking:update', { bookingId: booking.id, status: booking.status });

    return serializeBooking(booking);
  },

  async listMyBookings(userId: string, query: BookingListQuery) {
    const where: Prisma.BookingWhereInput = { patientId: userId, ...(query.status ? { status: query.status } : {}) };
    const [total, rows] = await Promise.all([
      prisma.booking.count({ where }),
      prisma.booking.findMany({
        where,
        include: bookingInclude,
        orderBy: { startsAt: 'desc' },
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
      }),
    ]);
    return { items: rows.map(serializeBooking), pagination: buildPaginationMeta(query.page, query.perPage, total) };
  },

  async getMyBooking(userId: string, bookingId: string) {
    const booking = await prisma.booking.findFirst({ where: { id: bookingId, patientId: userId }, include: bookingInclude });
    if (!booking) throw AppError.notFound('Booking not found');
    return serializeBooking(booking);
  },

  /** A customer may cancel a pending or confirmed booking before it starts. */
  async cancelMyBooking(
    userId: string,
    bookingId: string,
    reason: string | null | undefined,
    context: { ip?: string; userAgent?: string },
  ) {
    const booking = await prisma.booking.findFirst({ where: { id: bookingId, patientId: userId }, include: bookingInclude });
    if (!booking) throw AppError.notFound('Booking not found');
    if (!['PENDING', 'CONFIRMED'].includes(booking.status)) {
      throw AppError.badRequest('This booking can no longer be cancelled');
    }
    if (booking.startsAt.getTime() <= Date.now()) {
      throw AppError.badRequest('This appointment has already started');
    }

    await prisma.$transaction(async (tx) => {
      await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelReason: reason?.trim() || 'Cancelled by the customer',
        },
      });
      await tx.clinicSlot.updateMany({ where: { id: booking.slotId, status: 'BOOKED' }, data: { status: 'OPEN' } });
    });

    await recordAudit({
      actorId: userId,
      shopId: booking.shopId,
      action: 'booking.cancel.patient',
      entityType: 'Booking',
      entityId: booking.id,
      ip: context.ip,
      userAgent: context.userAgent,
    });

    const kind = booking.shop.kind;
    await notificationService.notify({
      userIds: await notificationService.shopRecipients(booking.shopId),
      type: 'booking.cancelled',
      title: 'Appointment cancelled by the customer',
      body: `${booking.patientName} · ${booking.bookingNumber} · ${booking.doctorName}`,
      data: { bookingId: booking.id, shopId: booking.shopId },
      push: {
        title: 'Appointment cancelled',
        body: `${booking.patientName} · ${booking.bookingNumber}`,
        url: bookingDashboardUrl(kind),
      },
    });
    emitToShop(booking.shopId, 'booking:update', { bookingId: booking.id, status: 'CANCELLED' });

    return serializeBooking(await loadBooking(booking.id));
  },

  // -------------------------------------------------------------------------
  // Booking UPI payment proof (salons that ask for it)
  // -------------------------------------------------------------------------

  /** Ownership and payment state are checked before the proof file is stored. */
  async prepareBookingPaymentProof(userId: string, bookingId: string) {
    const booking = await prisma.booking.findFirst({ where: { id: bookingId, patientId: userId } });
    if (!booking) throw AppError.notFound('Booking not found');
    if (booking.paymentMode !== 'UPI_PROOF') throw AppError.badRequest('This booking is paid at the salon');
    if (['CANCELLED', 'REJECTED', 'COMPLETED', 'NO_SHOW'].includes(booking.status)) {
      throw AppError.badRequest('This booking is closed');
    }
    if (booking.paymentStatus === 'PAID') throw AppError.conflict('This booking is already paid');
    if (booking.paymentStatus === 'VERIFICATION_PENDING') {
      throw AppError.conflict('The salon is already checking your payment');
    }
    return booking;
  },

  async attachBookingPaymentProof(
    userId: string,
    bookingId: string,
    proofUrl: string,
    input: BookingPaymentProofInput,
    context: { ip?: string; userAgent?: string },
  ) {
    const booking = await this.prepareBookingPaymentProof(userId, bookingId);

    await prisma.booking.update({
      where: { id: booking.id },
      data: {
        paymentProofUrl: proofUrl,
        paymentRef: input.upiTransactionRef ?? null,
        paymentStatus: 'VERIFICATION_PENDING',
        paymentSubmittedAt: new Date(),
        paymentRejectionReason: null,
      },
    });

    await recordAudit({
      actorId: userId,
      shopId: booking.shopId,
      action: 'booking.payment.submit',
      entityType: 'Booking',
      entityId: booking.id,
      metadata: { transactionRef: input.upiTransactionRef ?? null },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    const full = await loadBooking(booking.id);
    await notificationService.notify({
      userIds: await notificationService.shopRecipients(booking.shopId),
      type: 'booking.payment.proof',
      title: 'Payment proof to check',
      body: `${booking.patientName} sent a payment proof for ${booking.bookingNumber}.`,
      data: { bookingId: booking.id, shopId: booking.shopId },
      push: {
        title: 'Payment proof to check',
        body: booking.bookingNumber,
        url: bookingDashboardUrl(full.shop.kind),
      },
    });
    emitToShop(booking.shopId, 'booking:update', { bookingId: booking.id, status: full.status });

    return serializeBooking(full);
  },

  async verifyBookingPayment(
    userId: string,
    bookingId: string,
    note: string | null | undefined,
    context: { ip?: string; userAgent?: string },
  ) {
    const { shop } = await requireClinicTeam(userId);
    const booking = await prisma.booking.findFirst({ where: { id: bookingId, shopId: shop.id }, include: bookingInclude });
    if (!booking) throw AppError.notFound('Booking not found');
    if (booking.paymentStatus !== 'VERIFICATION_PENDING') {
      throw AppError.badRequest('There is no payment waiting for a check');
    }

    await prisma.booking.update({
      where: { id: booking.id },
      data: {
        paymentStatus: 'PAID',
        paymentVerifiedAt: new Date(),
        paymentRejectionReason: null,
        ...(note ? { clinicNote: note } : {}),
      },
    });

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'booking.payment.verify',
      entityType: 'Booking',
      entityId: booking.id,
      ip: context.ip,
      userAgent: context.userAgent,
    });

    await notificationService.notify({
      userIds: [booking.patientId],
      type: 'booking.payment.paid',
      title: 'Payment confirmed',
      body: `${booking.shop.name} confirmed your payment for ${booking.bookingNumber}.`,
      data: { bookingId: booking.id },
      push: { title: 'Payment confirmed', body: booking.bookingNumber, url: '/bookings' },
    });
    emitToShop(shop.id, 'booking:update', { bookingId: booking.id, status: booking.status });

    return serializeBooking(await loadBooking(booking.id));
  },

  async rejectBookingPayment(
    userId: string,
    bookingId: string,
    reason: string,
    context: { ip?: string; userAgent?: string },
  ) {
    const { shop } = await requireClinicTeam(userId);
    const booking = await prisma.booking.findFirst({ where: { id: bookingId, shopId: shop.id }, include: bookingInclude });
    if (!booking) throw AppError.notFound('Booking not found');
    if (booking.paymentStatus !== 'VERIFICATION_PENDING') {
      throw AppError.badRequest('There is no payment waiting for a check');
    }

    await prisma.booking.update({
      where: { id: booking.id },
      data: {
        paymentStatus: 'REJECTED',
        paymentRejectionReason: reason,
        paymentVerifiedAt: new Date(),
      },
    });

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'booking.payment.reject',
      entityType: 'Booking',
      entityId: booking.id,
      metadata: { reason },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    await notificationService.notify({
      userIds: [booking.patientId],
      type: 'booking.payment.rejected',
      title: 'Payment not accepted',
      body: `${booking.shop.name}: ${reason}`,
      data: { bookingId: booking.id },
      push: { title: 'Payment not accepted', body: reason, url: '/bookings' },
    });
    emitToShop(shop.id, 'booking:update', { bookingId: booking.id, status: booking.status });

    return serializeBooking(await loadBooking(booking.id));
  },
};
