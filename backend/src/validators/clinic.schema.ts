import { z } from 'zod';
import { imageUrlSchema, openingHoursSchema } from './shop.schema';

const optionalText = (max: number) => z.string().trim().max(max).optional().nullable();
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time like 09:30');
const dateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-20');
const isoDateTimeSchema = z.string().datetime({ offset: true, message: 'Use an ISO date and time with a time zone' });
const phoneSchema = z.string().trim().regex(/^[0-9+\-\s]{7,20}$/, 'Enter a valid phone number');
const upiSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/, 'Enter a valid UPI ID like clinic@upi');

const profileFields = {
  doctorName: z.string().trim().min(2, 'Enter the doctor name').max(120),
  qualification: optionalText(200),
  specialty: z.string().trim().min(2, 'Enter the specialty').max(80),
  registrationNumber: optionalText(80),
  bio: optionalText(1000),
  consultationFee: z.number().min(0).max(100000),
  slotDurationMinutes: z.number().int().min(5).max(240),
};

export const createClinicSchema = z.object({
  name: z.string().trim().min(2, 'Enter the clinic name').max(120),
  description: optionalText(2000),
  phone: phoneSchema,
  email: z.string().trim().toLowerCase().email('Enter a valid email address').optional().nullable(),
  addressLine1: z.string().trim().min(3, 'Enter the clinic address').max(200),
  addressLine2: optionalText(200),
  city: z.string().trim().min(2, 'Enter your city').max(80),
  state: optionalText(80),
  postalCode: z
    .string()
    .trim()
    .regex(/^[0-9]{5,6}$/, 'Enter a valid postal code')
    .optional()
    .nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  upiId: upiSchema.optional().nullable(),
  upiName: optionalText(120),
  logoUrl: imageUrlSchema.optional().nullable(),
  bannerUrl: imageUrlSchema.optional().nullable(),
  openingHours: openingHoursSchema.optional().nullable(),
  ...profileFields,
  slotDurationMinutes: profileFields.slotDurationMinutes.default(15),
  consultationFee: profileFields.consultationFee.default(0),
});

// Salons reuse the same profile fields with salon labels: doctorName is the
// stylist and specialty is the service type. A salon also picks how it takes
// the fee.
export const createSalonSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter the salon name').max(120),
    description: optionalText(2000),
    phone: phoneSchema,
    email: z.string().trim().toLowerCase().email('Enter a valid email address').optional().nullable(),
    addressLine1: z.string().trim().min(3, 'Enter the salon address').max(200),
    addressLine2: optionalText(200),
    city: z.string().trim().min(2, 'Enter your city').max(80),
    state: optionalText(80),
    postalCode: z
      .string()
      .trim()
      .regex(/^[0-9]{5,6}$/, 'Enter a valid postal code')
      .optional()
      .nullable(),
    latitude: z.number().min(-90).max(90).optional().nullable(),
    longitude: z.number().min(-180).max(180).optional().nullable(),
    upiId: upiSchema.optional().nullable(),
    upiName: optionalText(120),
    logoUrl: imageUrlSchema.optional().nullable(),
    bannerUrl: imageUrlSchema.optional().nullable(),
    openingHours: openingHoursSchema.optional().nullable(),
    paymentMode: z.enum(['PAY_AT_VENUE', 'UPI_PROOF']).default('PAY_AT_VENUE'),
    doctorName: z.string().trim().min(2, 'Enter the stylist name').max(120),
    qualification: optionalText(200),
    specialty: z.string().trim().min(2, 'Enter the service type').max(80),
    registrationNumber: optionalText(80),
    bio: optionalText(1000),
    consultationFee: z.number().min(0).max(100000).default(0),
    slotDurationMinutes: z.number().int().min(5).max(240).default(30),
  })
  .refine((value) => value.paymentMode !== 'UPI_PROOF' || Boolean(value.upiId), {
    message: 'Add a UPI ID so customers can pay you',
    path: ['upiId'],
  });

export const updateClinicProfileSchema = z.object({
  doctorName: profileFields.doctorName.optional(),
  qualification: profileFields.qualification,
  specialty: profileFields.specialty.optional(),
  registrationNumber: profileFields.registrationNumber,
  bio: profileFields.bio,
  consultationFee: profileFields.consultationFee.optional(),
  slotDurationMinutes: profileFields.slotDurationMinutes.optional(),
  isAcceptingBookings: z.boolean().optional(),
  paymentMode: z.enum(['PAY_AT_VENUE', 'UPI_PROOF']).optional(),
  upiId: upiSchema.optional().nullable(),
  upiName: optionalText(120),
});

export const createServiceSchema = z.object({
  name: z.string().trim().min(2, 'Enter the service name').max(80),
  price: z.number().min(0).max(100000),
  durationMinutes: z.number().int().min(5).max(480).default(30),
  sortOrder: z.number().int().min(0).max(999).optional(),
  isActive: z.boolean().optional(),
});

export const updateServiceSchema = z.object({
  name: z.string().trim().min(2, 'Enter the service name').max(80).optional(),
  price: z.number().min(0).max(100000).optional(),
  durationMinutes: z.number().int().min(5).max(480).optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
  isActive: z.boolean().optional(),
});

export const createSlotSchema = z.object({
  startsAt: isoDateTimeSchema,
  durationMinutes: z.number().int().min(5).max(480).optional(),
  note: optionalText(120),
});

export const generateSlotsSchema = z
  .object({
    fromDate: dateOnlySchema,
    toDate: dateOnlySchema,
    // JavaScript weekday numbers: 0 is Sunday, 1 is Monday, and so on.
    weekdays: z.array(z.number().int().min(0).max(6)).min(1, 'Pick at least one weekday').max(7),
    startTime: timeSchema,
    endTime: timeSchema,
    slotDurationMinutes: z.number().int().min(5).max(240).default(15),
    breakMinutes: z.number().int().min(0).max(60).default(0),
    // Minutes east of UTC for the clinic clock, for example 330 for India.
    timezoneOffsetMinutes: z.number().int().min(-720).max(840).default(0),
    note: optionalText(120),
  })
  .refine((value) => value.fromDate <= value.toDate, {
    message: 'The end date must be on or after the start date',
    path: ['toDate'],
  })
  .refine((value) => value.startTime < value.endTime, {
    message: 'The end time must be after the start time',
    path: ['endTime'],
  })
  .refine(
    (value) => {
      const from = Date.parse(`${value.fromDate}T00:00:00Z`);
      const to = Date.parse(`${value.toDate}T00:00:00Z`);
      return Number.isFinite(from) && Number.isFinite(to) && to - from <= 60 * 24 * 60 * 60 * 1000;
    },
    { message: 'Generate slots for 60 days or fewer at a time', path: ['toDate'] },
  );

export const updateSlotSchema = z.object({
  status: z.enum(['OPEN', 'BLOCKED']).optional(),
  note: optionalText(120),
});

export const slotListQuerySchema = z.object({
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  status: z.enum(['OPEN', 'BOOKED', 'BLOCKED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(50),
});

export const publicClinicQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  specialty: z.string().trim().max(80).optional(),
  city: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(48).default(12),
});

export const publicClinicQueryDetailSchema = z.object({
  days: z.coerce.number().int().min(1).max(30).default(14),
});

export const createBookingSchema = z.object({
  slotId: z.string().min(1).max(64),
  patientName: z.string().trim().min(2, 'Enter the name').max(120),
  patientPhone: phoneSchema,
  reason: optionalText(500),
  // Salons only: the chosen services. The total fee comes from their prices.
  serviceIds: z.array(z.string().min(1).max(64)).max(20).optional(),
});

export const bookingPaymentProofSchema = z.object({
  upiTransactionRef: z
    .string()
    .trim()
    .min(4, 'Enter the UPI reference from your payment app')
    .max(64)
    .optional()
    .nullable(),
});

export const bookingListQuerySchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'NO_SHOW']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(50).default(10),
});

export const ownerBookingListQuerySchema = bookingListQuerySchema.extend({
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
});

export const cancelBookingSchema = z.object({
  reason: z.string().trim().max(300).optional().nullable(),
});

export const updateBookingStatusSchema = z.object({
  status: z.enum(['CONFIRMED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'NO_SHOW']),
  note: z.string().trim().max(300).optional().nullable(),
  reason: z.string().trim().max(300).optional().nullable(),
});

export type CreateClinicInput = z.infer<typeof createClinicSchema>;
export type CreateSalonInput = z.infer<typeof createSalonSchema>;
export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
export type BookingPaymentProofInput = z.infer<typeof bookingPaymentProofSchema>;
export type UpdateClinicProfileInput = z.infer<typeof updateClinicProfileSchema>;
export type CreateSlotInput = z.infer<typeof createSlotSchema>;
export type GenerateSlotsInput = z.infer<typeof generateSlotsSchema>;
export type UpdateSlotInput = z.infer<typeof updateSlotSchema>;
export type SlotListQuery = z.infer<typeof slotListQuerySchema>;
export type PublicClinicQuery = z.infer<typeof publicClinicQuerySchema>;
export type PublicClinicDetailQuery = z.infer<typeof publicClinicQueryDetailSchema>;
export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type BookingListQuery = z.infer<typeof bookingListQuerySchema>;
export type OwnerBookingListQuery = z.infer<typeof ownerBookingListQuerySchema>;
export type UpdateBookingStatusInput = z.infer<typeof updateBookingStatusSchema>;
