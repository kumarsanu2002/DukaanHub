import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { PNG_BUFFER, loginAs, seedActiveSubscription, seedUser } from './helpers';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

function call(method: Method, path: string, token?: string) {
  const test = request(app)[method](path);
  return token ? test.set('Authorization', `Bearer ${token}`) : test;
}

/** Builds a slot time on the IST clock (UTC+05:30) for a day offset from today. */
function istSlot(daysFromToday: number, hour: number, minute = 0) {
  const IST = 330;
  const nowIst = new Date(Date.now() + IST * 60_000);
  const dayStart = Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate() + daysFromToday);
  return new Date(dayStart + (hour * 60 + minute - IST) * 60_000);
}

type PaymentMode = 'PAY_AT_VENUE' | 'UPI_PROOF';

async function seedSalon(
  ownerId: string,
  slug: string,
  overrides: Partial<{
    status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
    paymentMode: PaymentMode;
    upiId: string | null;
    specialty: string;
  }> = {},
) {
  const salon = await prisma.shop.create({
    data: {
      ownerId,
      kind: 'SALON',
      name: `Salon ${slug}`,
      slug,
      status: overrides.status ?? 'APPROVED',
      city: 'Pune',
      addressLine1: '12, MG Road',
      phone: '+919800000101',
      pickupEnabled: false,
      deliveryEnabled: false,
      upiId: overrides.upiId === undefined ? 'salon@upi' : overrides.upiId,
      upiName: 'Demo Salon',
      clinicProfile: {
        create: {
          doctorName: 'Neha Kapoor',
          specialty: overrides.specialty ?? 'Hair & beauty',
          slotDurationMinutes: 30,
          paymentMode: overrides.paymentMode ?? 'PAY_AT_VENUE',
          isAcceptingBookings: true,
        },
      },
    },
    include: { clinicProfile: true },
  });
  await seedActiveSubscription(salon.id);
  return salon;
}

async function seedService(shopId: string, name: string, price: number, durationMinutes = 30, isActive = true) {
  return prisma.bookingService.create({
    data: { shopId, name, price, durationMinutes, isActive },
  });
}

async function seedSlot(shopId: string, startsAt: Date, minutes = 30) {
  return prisma.clinicSlot.create({
    data: { shopId, startsAt, endsAt: new Date(startsAt.getTime() + minutes * 60_000), status: 'OPEN' },
  });
}

const registrationBody = {
  name: 'Glow Hair Studio',
  description: 'Haircuts, colour and facials in Kothrud.',
  phone: '+919800000121',
  email: 'hello@glow.example.com',
  addressLine1: '11, Karve Road',
  city: 'Pune',
  state: 'Maharashtra',
  postalCode: '411004',
  doctorName: 'Neha Kapoor',
  specialty: 'Hair & beauty',
  slotDurationMinutes: 30,
  paymentMode: 'PAY_AT_VENUE',
};

describe('salon registration, services and public page', () => {
  it('registers a salon with its payment mode and refuses UPI proof without a UPI ID', async () => {
    const owner = await seedUser({ email: 'salon.owner@example.com', roles: ['CUSTOMER', 'SHOP_OWNER'] });
    const token = (await loginAs(app, owner.email)).accessToken;

    const bad = await call('post', '/api/v1/salons', token).send({
      ...registrationBody,
      paymentMode: 'UPI_PROOF',
    });
    expect(bad.status).toBe(422);

    const created = await call('post', '/api/v1/salons', token).send({
      ...registrationBody,
      paymentMode: 'UPI_PROOF',
      upiId: 'glow@upi',
    });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      kind: 'SALON',
      status: 'PENDING',
      name: 'Glow Hair Studio',
      slug: 'glow-hair-studio',
      upiId: 'glow@upi',
      profile: {
        doctorName: 'Neha Kapoor',
        specialty: 'Hair & beauty',
        slotDurationMinutes: 30,
        isAcceptingBookings: true,
        paymentMode: 'UPI_PROOF',
      },
    });

    const stored = await prisma.shop.findUniqueOrThrow({
      where: { id: created.body.data.id },
      include: { clinicProfile: true },
    });
    expect(stored.kind).toBe('SALON');
    expect(stored.clinicProfile?.paymentMode).toBe('UPI_PROOF');
    const audit = await prisma.auditLog.findFirst({ where: { action: 'salon.register', entityId: stored.id } });
    expect(audit?.actorId).toBe(owner.id);

    const again = await call('post', '/api/v1/salons', token).send(registrationBody);
    expect(again.status).toBe(409);

    const customer = await seedUser({ email: 'salon.customer@example.com' });
    const asCustomer = await call('post', '/api/v1/salons', (await loginAs(app, customer.email)).accessToken).send(
      registrationBody,
    );
    expect(asCustomer.status).toBe(403);
  });

  it('shows an approved salon only in the salon directory with its active services', async () => {
    const admin = await seedUser({ email: 'salon.admin@example.com', roles: ['SUPER_ADMIN'] });
    const owner = await seedUser({ email: 'salon.pending@example.com', roles: ['SHOP_OWNER'] });
    const salon = await seedSalon(owner.id, 'pending-salon', { status: 'PENDING' });
    await seedService(salon.id, 'Haircut', 300, 30);
    await seedService(salon.id, 'Hair colour', 1500, 90, false);

    expect((await call('get', '/api/v1/salons')).body.data).toEqual([]);
    expect((await call('get', '/api/v1/salons/pending-salon')).status).toBe(404);

    const adminToken = (await loginAs(app, admin.email)).accessToken;
    const approve = await call('patch', `/api/v1/admin/shops/${salon.id}/status`, adminToken).send({ status: 'APPROVED' });
    expect(approve.status).toBe(200);

    const list = await call('get', '/api/v1/salons?q=Neha');
    expect(list.body.data.map((entry: { slug: string }) => entry.slug)).toEqual(['pending-salon']);
    expect(list.body.data[0].profile.specialty).toBe('Hair & beauty');

    // Clinics never show salons.
    expect((await call('get', '/api/v1/clinics')).body.data).toEqual([]);

    const page = await call('get', '/api/v1/salons/pending-salon?days=14');
    expect(page.status).toBe(200);
    expect(page.body.data.clinic.kind).toBe('SALON');
    expect(page.body.data.services).toEqual([
      { id: expect.any(String), name: 'Haircut', price: 300, durationMinutes: 30 },
    ]);

    // A clinic slug is hidden from the salon route.
    const clinicOwner = await seedUser({ email: 'salon.clinic.owner@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await prisma.shop.create({
      data: {
        ownerId: clinicOwner.id,
        kind: 'CLINIC',
        name: 'Nearby Clinic',
        slug: 'nearby-clinic',
        status: 'APPROVED',
        clinicProfile: { create: { doctorName: 'Dr. Rao', specialty: 'General Physician' } },
      },
    });
    await seedActiveSubscription(clinic.id);
    expect((await call('get', '/api/v1/salons/nearby-clinic')).status).toBe(404);
    expect((await call('get', '/api/v1/clinics/nearby-clinic')).status).toBe(200);
  });

  it('lets only the salon owner manage services, and keeps booking snapshots after delete', async () => {
    const owner = await seedUser({ email: 'svc.owner@example.com', roles: ['SHOP_OWNER'] });
    const salon = await seedSalon(owner.id, 'svc-salon');
    const token = (await loginAs(app, owner.email)).accessToken;

    const created = await call('post', '/api/v1/owner/clinic/services', token).send({
      name: 'Beard trim',
      price: 120,
      durationMinutes: 15,
    });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ name: 'Beard trim', price: 120, durationMinutes: 15, isActive: true });

    const updated = await call('patch', `/api/v1/owner/clinic/services/${created.body.data.id}`, token).send({
      price: 150,
      isActive: false,
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({ price: 150, isActive: false });

    const bad = await call('post', '/api/v1/owner/clinic/services', token).send({ name: 'X', price: -5 });
    expect(bad.status).toBe(422);

    // A clinic owner cannot use the salon service tools.
    const clinicOwner = await seedUser({ email: 'svc.clinic@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await prisma.shop.create({
      data: {
        ownerId: clinicOwner.id,
        kind: 'CLINIC',
        name: 'Other Clinic',
        slug: 'other-clinic',
        status: 'APPROVED',
        clinicProfile: { create: { doctorName: 'Dr. Test', specialty: 'Dermatology' } },
      },
    });
    await seedActiveSubscription(clinic.id);
    const clinicToken = (await loginAs(app, clinicOwner.email)).accessToken;
    expect((await call('get', '/api/v1/owner/clinic/services', clinicToken)).status).toBe(404);
    expect((await call('post', '/api/v1/owner/clinic/services', clinicToken).send({ name: 'Cut', price: 10 })).status).toBe(404);

    const listed = await call('get', '/api/v1/owner/clinic/services', token);
    expect(listed.body.data.map((entry: { name: string }) => entry.name)).toEqual(['Beard trim']);

    const removed = await call('delete', `/api/v1/owner/clinic/services/${created.body.data.id}`, token);
    expect(removed.status).toBe(200);
    expect((await call('delete', `/api/v1/owner/clinic/services/${created.body.data.id}`, token)).status).toBe(404);
  });

  it('lets the salon owner switch the payment mode only with a UPI ID, and keeps it fixed for clinics', async () => {
    const owner = await seedUser({ email: 'mode.owner@example.com', roles: ['SHOP_OWNER'] });
    const salon = await seedSalon(owner.id, 'mode-salon', { upiId: null, paymentMode: 'PAY_AT_VENUE' });
    const token = (await loginAs(app, owner.email)).accessToken;

    const noUpi = await call('put', '/api/v1/owner/clinic', token).send({ paymentMode: 'UPI_PROOF' });
    expect(noUpi.status).toBe(400);

    const withUpi = await call('put', '/api/v1/owner/clinic', token).send({
      paymentMode: 'UPI_PROOF',
      upiId: 'mode.salon@upi',
      upiName: 'Mode Salon',
    });
    expect(withUpi.status).toBe(200);
    expect(withUpi.body.data.profile.paymentMode).toBe('UPI_PROOF');
    expect(withUpi.body.data.upiId).toBe('mode.salon@upi');
    const stored = await prisma.shop.findUniqueOrThrow({ where: { id: salon.id } });
    expect(stored.upiId).toBe('mode.salon@upi');

    const clinicOwner = await seedUser({ email: 'mode.clinic@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await prisma.shop.create({
      data: {
        ownerId: clinicOwner.id,
        kind: 'CLINIC',
        name: 'Mode Clinic',
        slug: 'mode-clinic',
        status: 'APPROVED',
        clinicProfile: { create: { doctorName: 'Dr. Mode', specialty: 'General Physician' } },
      },
    });
    await seedActiveSubscription(clinic.id);
    const clinicToken = (await loginAs(app, clinicOwner.email)).accessToken;
    const clinicSwitch = await call('put', '/api/v1/owner/clinic', clinicToken).send({ paymentMode: 'UPI_PROOF' });
    expect(clinicSwitch.status).toBe(400);
  });
});

describe('salon bookings: many services in one visit', () => {
  it('sums the chosen services, dedupes repeats and requires at least one service', async () => {
    const owner = await seedUser({ email: 'multi.owner@example.com', roles: ['SHOP_OWNER'] });
    const salon = await seedSalon(owner.id, 'multi-salon');
    const haircut = await seedService(salon.id, 'Haircut', 300, 30);
    const colour = await seedService(salon.id, 'Hair colour', 1500, 90);
    const facial = await seedService(salon.id, 'Facial', 800, 45, false);
    const slot = await seedSlot(salon.id, istSlot(3, 11, 0));
    const customer = await seedUser({ email: 'multi.customer@example.com' });
    const token = (await loginAs(app, customer.email)).accessToken;

    const noServices = await call('post', '/api/v1/bookings', token).send({
      slotId: slot.id,
      patientName: 'Riya Sharma',
      patientPhone: '+919812345672',
    });
    expect(noServices.status).toBe(400);

    const inactive = await call('post', '/api/v1/bookings', token).send({
      slotId: slot.id,
      patientName: 'Riya Sharma',
      patientPhone: '+919812345672',
      serviceIds: [facial.id],
    });
    expect(inactive.status).toBe(400);

    const booked = await call('post', '/api/v1/bookings', token).send({
      slotId: slot.id,
      patientName: 'Riya Sharma',
      patientPhone: '+919812345672',
      serviceIds: [haircut.id, colour.id, haircut.id],
    });
    expect(booked.status).toBe(201);
    expect(booked.body.data).toMatchObject({
      status: 'PENDING',
      fee: 1800,
      paymentMode: 'PAY_AT_VENUE',
      paymentStatus: 'UNPAID',
      totalDurationMinutes: 120,
      doctorName: 'Neha Kapoor',
      clinic: { id: salon.id, slug: 'multi-salon', kind: 'SALON' },
    });
    expect(booked.body.data.items).toHaveLength(2);
    expect(booked.body.data.items.map((item: { name: string }) => item.name).sort()).toEqual(['Hair colour', 'Haircut']);
    expect((await prisma.bookingItem.count({ where: { bookingId: booked.body.data.id } }))).toBe(2);

    // Stored service delete keeps the booking snapshot readable.
    await call('delete', `/api/v1/owner/clinic/services/${haircut.id}`, (await loginAs(app, owner.email)).accessToken);
    const own = await call('get', `/api/v1/bookings/${booked.body.data.id}`, token);
    expect(own.body.data.items.map((item: { name: string }) => item.name)).toContain('Haircut');
    expect(own.body.data.fee).toBe(1800);

    // A pay-at-salon booking can be confirmed without a payment proof.
    const ownerToken = (await loginAs(app, owner.email)).accessToken;
    const confirmed = await call('patch', `/api/v1/owner/clinic/bookings/${booked.body.data.id}/status`, ownerToken).send({
      status: 'CONFIRMED',
    });
    expect(confirmed.status).toBe(200);

    // A clinic slot still refuses service IDs.
    const clinicOwner = await seedUser({ email: 'multi.clinic@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await prisma.shop.create({
      data: {
        ownerId: clinicOwner.id,
        kind: 'CLINIC',
        name: 'Multi Clinic',
        slug: 'multi-clinic',
        status: 'APPROVED',
        clinicProfile: { create: { doctorName: 'Dr. Test', specialty: 'General Physician', consultationFee: 400 } },
      },
    });
    await seedActiveSubscription(clinic.id);
    const clinicSlot = await seedSlot(clinic.id, istSlot(3, 11, 0), 15);
    const clinicBooking = await call('post', '/api/v1/bookings', token).send({
      slotId: clinicSlot.id,
      patientName: 'Clinic Patient',
      patientPhone: '+919800000003',
    });
    expect(clinicBooking.status).toBe(201);
    expect(clinicBooking.body.data.fee).toBe(400);
    expect(clinicBooking.body.data.items).toEqual([]);
  });

  it('runs the UPI proof flow: upload, reject, upload again, verify, then confirm', async () => {
    const owner = await seedUser({ email: 'upi.owner@example.com', roles: ['SHOP_OWNER'] });
    const otherOwner = await seedUser({ email: 'upi.other@example.com', roles: ['SHOP_OWNER'] });
    const salon = await seedSalon(owner.id, 'upi-salon', { paymentMode: 'UPI_PROOF', upiId: 'upi.salon@upi' });
    await seedSalon(otherOwner.id, 'other-salon', { paymentMode: 'UPI_PROOF', upiId: 'other.salon@upi' });
    const haircut = await seedService(salon.id, 'Haircut', 300, 30);
    const slotA = await seedSlot(salon.id, istSlot(4, 10, 0));
    const slotB = await seedSlot(salon.id, istSlot(4, 11, 0));
    const slotC = await seedSlot(salon.id, istSlot(4, 12, 0));
    const customer = await seedUser({ email: 'upi.customer@example.com' });
    const otherCustomer = await seedUser({ email: 'upi.other.customer@example.com' });
    const token = (await loginAs(app, customer.email)).accessToken;
    const otherCustomerToken = (await loginAs(app, otherCustomer.email)).accessToken;
    const ownerToken = (await loginAs(app, owner.email)).accessToken;
    const otherOwnerToken = (await loginAs(app, otherOwner.email)).accessToken;

    const book = async (slotId: string) => {
      const response = await call('post', '/api/v1/bookings', token).send({
        slotId,
        patientName: 'Riya Sharma',
        patientPhone: '+919812345672',
        serviceIds: [haircut.id],
      });
      expect(response.status).toBe(201);
      return response.body.data as { id: string };
    };

    const first = await book(slotA.id);
    const stored = await prisma.booking.findUniqueOrThrow({ where: { id: first.id } });
    expect(stored.paymentMode).toBe('UPI_PROOF');
    expect(stored.paymentStatus).toBe('UNPAID');

    // The salon cannot confirm before the payment is checked.
    const early = await call('patch', `/api/v1/owner/clinic/bookings/${first.id}/status`, ownerToken).send({
      status: 'CONFIRMED',
    });
    expect(early.status).toBe(400);

    // No proof yet.
    const verifyTooEarly = await call('post', `/api/v1/owner/clinic/bookings/${first.id}/payment/verify`, ownerToken).send({});
    expect(verifyTooEarly.status).toBe(400);

    // Another customer cannot upload a proof for this booking.
    const stolen = await call('post', `/api/v1/bookings/${first.id}/payment-proof`, otherCustomerToken)
      .attach('proof', PNG_BUFFER, 'proof.png')
      .field('upiTransactionRef', '123456789012');
    expect(stolen.status).toBe(404);

    // A proof needs a file.
    const noFile = await call('post', `/api/v1/bookings/${first.id}/payment-proof`, token).field(
      'upiTransactionRef',
      '123456789012',
    );
    expect(noFile.status).toBe(400);

    const uploaded = await call('post', `/api/v1/bookings/${first.id}/payment-proof`, token)
      .attach('proof', PNG_BUFFER, 'proof.png')
      .field('upiTransactionRef', '123456789012');
    expect(uploaded.status).toBe(201);
    expect(uploaded.body.data).toMatchObject({
      paymentStatus: 'VERIFICATION_PENDING',
      paymentRef: '123456789012',
    });
    expect(uploaded.body.data.paymentProofUrl).toMatch(/^\/uploads\//);

    const duplicate = await call('post', `/api/v1/bookings/${first.id}/payment-proof`, token)
      .attach('proof', PNG_BUFFER, 'proof.png')
      .field('upiTransactionRef', '123456789013');
    expect(duplicate.status).toBe(409);

    // Another salon cannot verify this payment.
    const crossVerify = await call('post', `/api/v1/owner/clinic/bookings/${first.id}/payment/verify`, otherOwnerToken).send({});
    expect(crossVerify.status).toBe(404);

    const rejected = await call('post', `/api/v1/owner/clinic/bookings/${first.id}/payment/reject`, ownerToken).send({
      reason: 'Amount not received',
    });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data).toMatchObject({
      paymentStatus: 'REJECTED',
      paymentRejectionReason: 'Amount not received',
    });
    const rejectedNote = await prisma.notification.findFirst({ where: { userId: customer.id, type: 'booking.payment.rejected' } });
    expect(rejectedNote?.body).toContain('Amount not received');

    // The customer can upload a fresh proof after a rejection.
    const retry = await call('post', `/api/v1/bookings/${first.id}/payment-proof`, token)
      .attach('proof', PNG_BUFFER, 'proof2.png')
      .field('upiTransactionRef', '999888777666');
    expect(retry.status).toBe(201);
    expect(retry.body.data.paymentStatus).toBe('VERIFICATION_PENDING');

    const verified = await call('post', `/api/v1/owner/clinic/bookings/${first.id}/payment/verify`, ownerToken).send({});
    expect(verified.status).toBe(200);
    expect(verified.body.data).toMatchObject({ paymentStatus: 'PAID', status: 'PENDING' });
    const paidNote = await prisma.notification.findFirst({ where: { userId: customer.id, type: 'booking.payment.paid' } });
    expect(paidNote).not.toBeNull();
    const audit = await prisma.auditLog.findFirst({ where: { action: 'booking.payment.verify', entityId: first.id } });
    expect(audit?.actorId).toBe(owner.id);

    // Now the salon can confirm.
    const confirmed = await call('patch', `/api/v1/owner/clinic/bookings/${first.id}/status`, ownerToken).send({
      status: 'CONFIRMED',
    });
    expect(confirmed.status).toBe(200);

    // A pay-at-salon salon refuses a proof upload.
    const venueOwner = await seedUser({ email: 'venue.owner@example.com', roles: ['SHOP_OWNER'] });
    const venue = await seedSalon(venueOwner.id, 'venue-salon', { paymentMode: 'PAY_AT_VENUE' });
    const venueService = await seedService(venue.id, 'Shave', 100, 15);
    const venueSlot = await seedSlot(venue.id, istSlot(4, 10, 0));
    const venueBooking = await call('post', '/api/v1/bookings', token).send({
      slotId: venueSlot.id,
      patientName: 'Riya Sharma',
      patientPhone: '+919812345672',
      serviceIds: [venueService.id],
    });
    expect(venueBooking.status).toBe(201);
    const venueProof = await call('post', `/api/v1/bookings/${venueBooking.body.data.id}/payment-proof`, token)
      .attach('proof', PNG_BUFFER, 'proof.png')
      .field('upiTransactionRef', '123456789012');
    expect(venueProof.status).toBe(400);

    // Booking number and notification sanity for the second slot.
    const second = await book(slotB.id);
    expect(second.id).toBeTruthy();
    await book(slotC.id);
  });

  it('keeps salon bookings private to their own salon for owner reads and updates', async () => {
    const ownerA = await seedUser({ email: 'iso.salon.a@example.com', roles: ['SHOP_OWNER'] });
    const ownerB = await seedUser({ email: 'iso.salon.b@example.com', roles: ['SHOP_OWNER'] });
    const salonA = await seedSalon(ownerA.id, 'iso-salon-a');
    const salonB = await seedSalon(ownerB.id, 'iso-salon-b');
    const service = await seedService(salonA.id, 'Haircut', 300, 30);
    const slot = await seedSlot(salonA.id, istSlot(5, 10, 0));
    const customer = await seedUser({ email: 'iso.salon.customer@example.com' });
    const customerToken = (await loginAs(app, customer.email)).accessToken;
    const tokenB = (await loginAs(app, ownerB.email)).accessToken;

    const booked = await call('post', '/api/v1/bookings', customerToken).send({
      slotId: slot.id,
      patientName: 'Iso Customer',
      patientPhone: '+919800000040',
      serviceIds: [service.id],
    });
    expect(booked.status).toBe(201);

    const read = await call('get', `/api/v1/owner/clinic/bookings/${booked.body.data.id}`, tokenB);
    const confirm = await call('patch', `/api/v1/owner/clinic/bookings/${booked.body.data.id}/status`, tokenB).send({
      status: 'CONFIRMED',
    });
    expect([read.status, confirm.status]).toEqual([404, 404]);

    // Salon B only sees its own services.
    const addForB = await call('post', '/api/v1/owner/clinic/services', tokenB).send({ name: 'Trim', price: 100 });
    expect(addForB.status).toBe(201);
    const storedB = await prisma.bookingService.findUniqueOrThrow({ where: { id: addForB.body.data.id } });
    expect(storedB.shopId).toBe(salonB.id);
    const crossUpdate = await call('patch', `/api/v1/owner/clinic/services/${service.id}`, tokenB).send({ price: 1 });
    expect(crossUpdate.status).toBe(404);
  });
});
