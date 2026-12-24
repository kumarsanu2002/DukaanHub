import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { loginAs, seedActiveSubscription, seedShop, seedUser } from './helpers';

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

async function seedClinic(
  ownerId: string,
  slug: string,
  overrides: Partial<{ status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED'; specialty: string; city: string; name: string }> = {},
) {
  const clinic = await prisma.shop.create({
    data: {
      ownerId,
      kind: 'CLINIC',
      name: overrides.name ?? `Clinic ${slug}`,
      slug,
      status: overrides.status ?? 'APPROVED',
      city: overrides.city ?? 'Pune',
      addressLine1: '21, FC Road',
      phone: '+919800000001',
      pickupEnabled: false,
      deliveryEnabled: false,
      clinicProfile: {
        create: {
          doctorName: 'Dr. Test Rao',
          qualification: 'MBBS',
          specialty: overrides.specialty ?? 'General Physician',
          consultationFee: 500,
          slotDurationMinutes: 15,
          isAcceptingBookings: true,
        },
      },
    },
    include: { clinicProfile: true },
  });
  // Clinics follow the same rule: approved plus an active plan before going public.
  await seedActiveSubscription(clinic.id);
  return clinic;
}

async function seedSlot(shopId: string, startsAt: Date, status: 'OPEN' | 'BOOKED' | 'BLOCKED' = 'OPEN', minutes = 15) {
  return prisma.clinicSlot.create({
    data: { shopId, startsAt, endsAt: new Date(startsAt.getTime() + minutes * 60_000), status },
  });
}

const registrationBody = {
  name: 'Sunrise Clinic',
  description: 'Family medicine clinic',
  phone: '+919800000111',
  email: 'clinic@example.com',
  addressLine1: '21, FC Road',
  city: 'Pune',
  state: 'Maharashtra',
  postalCode: '411004',
  doctorName: 'Dr. Ananya Rao',
  qualification: 'MBBS, MD',
  specialty: 'General Physician',
  registrationNumber: 'MMC-2014-12345',
  consultationFee: 500,
  slotDurationMinutes: 15,
};

describe('clinic registration and public directory', () => {
  it('registers a clinic as a PENDING shop with a doctor profile and blocks a second one', async () => {
    const owner = await seedUser({ email: 'clinic.owner@example.com', roles: ['CUSTOMER', 'SHOP_OWNER'] });
    const token = (await loginAs(app, owner.email)).accessToken;

    const created = await call('post', '/api/v1/clinics', token).send(registrationBody);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      kind: 'CLINIC',
      status: 'PENDING',
      name: 'Sunrise Clinic',
      slug: 'sunrise-clinic',
      profile: {
        doctorName: 'Dr. Ananya Rao',
        specialty: 'General Physician',
        consultationFee: 500,
        slotDurationMinutes: 15,
        isAcceptingBookings: true,
      },
    });

    const stored = await prisma.shop.findUniqueOrThrow({ where: { id: created.body.data.id }, include: { clinicProfile: true } });
    expect(stored.kind).toBe('CLINIC');
    expect(stored.ownerId).toBe(owner.id);
    expect(stored.clinicProfile?.doctorName).toBe('Dr. Ananya Rao');
    const audit = await prisma.auditLog.findFirst({ where: { action: 'clinic.register', entityId: stored.id } });
    expect(audit?.actorId).toBe(owner.id);

    const again = await call('post', '/api/v1/clinics', token).send(registrationBody);
    expect(again.status).toBe(409);

    const validation = await call('post', '/api/v1/clinics', token).send({ name: 'X' });
    expect(validation.status).toBe(422);
  });

  it('blocks customers and regular staff from clinic registration', async () => {
    const customer = await seedUser({ email: 'clinic.customer@example.com' });
    const staff = await seedUser({ email: 'clinic.staff@example.com', roles: ['STAFF'] });

    const asCustomer = await call('post', '/api/v1/clinics', (await loginAs(app, customer.email)).accessToken).send(registrationBody);
    const asStaff = await call('post', '/api/v1/clinics', (await loginAs(app, staff.email)).accessToken).send(registrationBody);
    expect([asCustomer.status, asStaff.status]).toEqual([403, 403]);
    expect(await prisma.shop.count()).toBe(0);
  });

  it('keeps pending clinics out of the public directory until an admin approves them', async () => {
    const admin = await seedUser({ email: 'root@dukaanhub.test', roles: ['SUPER_ADMIN'] });
    const owner = await seedUser({ email: 'pending.clinic@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await seedClinic(owner.id, 'pending-clinic', { status: 'PENDING', specialty: 'Dermatology' });

    const before = await call('get', '/api/v1/clinics');
    expect(before.status).toBe(200);
    expect(before.body.data).toEqual([]);
    expect((await call('get', '/api/v1/clinics/pending-clinic')).status).toBe(404);

    const adminToken = (await loginAs(app, admin.email)).accessToken;
    const approve = await call('patch', `/api/v1/admin/shops/${clinic.id}/status`, adminToken).send({ status: 'APPROVED' });
    expect(approve.status).toBe(200);

    const after = await call('get', '/api/v1/clinics');
    expect(after.body.data.map((entry: { slug: string }) => entry.slug)).toEqual(['pending-clinic']);
    expect(after.body.data[0].profile.doctorName).toBe('Dr. Test Rao');
    expect(after.body.meta.total).toBe(1);

    const page = await call('get', '/api/v1/clinics/pending-clinic');
    expect(page.status).toBe(200);
    expect(page.body.data.clinic.profile.specialty).toBe('Dermatology');
    expect(page.body.data.slots).toEqual([]);
  });

  it('filters the public directory by text, specialty and city, and hides ordinary shops', async () => {
    const ownerA = await seedUser({ email: 'dir.a@example.com', roles: ['SHOP_OWNER'] });
    const ownerB = await seedUser({ email: 'dir.b@example.com', roles: ['SHOP_OWNER'] });
    const ownerC = await seedUser({ email: 'dir.c@example.com', roles: ['SHOP_OWNER'] });
    await seedClinic(ownerA.id, 'heart-care', { name: 'Heart Care Centre', specialty: 'Cardiology', city: 'Pune' });
    await seedClinic(ownerB.id, 'skin-care', { name: 'Skin Care Centre', specialty: 'Dermatology', city: 'Mumbai' });
    await seedShop(ownerC.id, 'plain-shop', { name: 'Plain Shop' });

    const bySpecialty = await call('get', '/api/v1/clinics?specialty=cardio');
    expect(bySpecialty.body.data.map((entry: { slug: string }) => entry.slug)).toEqual(['heart-care']);

    const byCity = await call('get', '/api/v1/clinics?city=mumbai');
    expect(byCity.body.data.map((entry: { slug: string }) => entry.slug)).toEqual(['skin-care']);

    const byDoctor = await call('get', '/api/v1/clinics?q=Test%20Rao');
    expect(byDoctor.body.data).toHaveLength(2);

    const all = await call('get', '/api/v1/clinics');
    expect(all.body.data).toHaveLength(2);
    expect(all.body.data.some((entry: { slug: string }) => entry.slug === 'plain-shop')).toBe(false);
  });
});

describe('owner clinic profile and slot management', () => {
  it('reads and updates the clinic profile and hides it from a non-clinic shop', async () => {
    const owner = await seedUser({ email: 'profile.owner@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await seedClinic(owner.id, 'profile-clinic', { status: 'PENDING' });
    const token = (await loginAs(app, owner.email)).accessToken;

    const mine = await call('get', '/api/v1/owner/clinic', token);
    expect(mine.status).toBe(200);
    expect(mine.body.data.profile.doctorName).toBe('Dr. Test Rao');

    const updated = await call('put', '/api/v1/owner/clinic', token).send({
      consultationFee: 700,
      bio: 'Evening clinic on weekdays.',
      isAcceptingBookings: false,
      slotDurationMinutes: 20,
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data.profile).toMatchObject({
      consultationFee: 700,
      bio: 'Evening clinic on weekdays.',
      isAcceptingBookings: false,
      slotDurationMinutes: 20,
    });
    const stored = await prisma.clinicProfile.findUniqueOrThrow({ where: { shopId: clinic.id } });
    expect(Number(stored.consultationFee)).toBe(700);
    expect(stored.isAcceptingBookings).toBe(false);
    const audit = await prisma.auditLog.findFirst({ where: { action: 'clinic.profile.update', shopId: clinic.id } });
    expect(audit).not.toBeNull();

    const shopOwner = await seedUser({ email: 'plain.owner@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(shopOwner.id, 'plain-shop');
    const plainToken = (await loginAs(app, shopOwner.email)).accessToken;
    const plainRead = await call('get', '/api/v1/owner/clinic', plainToken);
    const plainWrite = await call('put', '/api/v1/owner/clinic', plainToken).send({ consultationFee: 100 });
    expect([plainRead.status, plainWrite.status]).toEqual([404, 404]);

    const customer = await seedUser({ email: 'profile.customer@example.com' });
    const customerToken = (await loginAs(app, customer.email)).accessToken;
    expect((await call('get', '/api/v1/owner/clinic', customerToken)).status).toBe(403);
  });

  it('creates single slots, refuses past or overlapping slots, and validates input', async () => {
    const owner = await seedUser({ email: 'slot.owner@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await seedClinic(owner.id, 'slot-clinic');
    const token = (await loginAs(app, owner.email)).accessToken;

    const start = istSlot(3, 10, 0);
    const created = await call('post', '/api/v1/owner/clinic/slots', token).send({ startsAt: start.toISOString(), note: 'Morning OPD' });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ status: 'OPEN', note: 'Morning OPD' });
    expect(new Date(created.body.data.endsAt).getTime() - new Date(created.body.data.startsAt).getTime()).toBe(15 * 60_000);

    const overlap = await call('post', '/api/v1/owner/clinic/slots', token).send({ startsAt: new Date(start.getTime() + 10 * 60_000).toISOString() });
    expect(overlap.status).toBe(409);

    const sameStart = await call('post', '/api/v1/owner/clinic/slots', token).send({ startsAt: start.toISOString() });
    expect(sameStart.status).toBe(409);

    const backToBack = await call('post', '/api/v1/owner/clinic/slots', token).send({ startsAt: new Date(start.getTime() + 15 * 60_000).toISOString(), durationMinutes: 30 });
    expect(backToBack.status).toBe(201);

    const past = await call('post', '/api/v1/owner/clinic/slots', token).send({ startsAt: new Date(Date.now() - 60 * 60_000).toISOString() });
    expect(past.status).toBe(400);

    const badBody = await call('post', '/api/v1/owner/clinic/slots', token).send({ startsAt: 'tomorrow at ten' });
    expect(badBody.status).toBe(422);

    const stored = await prisma.clinicSlot.findMany({ where: { shopId: clinic.id }, orderBy: { startsAt: 'asc' } });
    expect(stored).toHaveLength(2);
    expect(stored.every((slot) => slot.status === 'OPEN')).toBe(true);
  });

  it('generates slots on chosen weekdays in the clinic time zone and skips existing ones', async () => {
    const owner = await seedUser({ email: 'gen.owner@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await seedClinic(owner.id, 'gen-clinic');
    const token = (await loginAs(app, owner.email)).accessToken;

    // 4 Jan 2027 is a Monday, 10 Jan 2027 is a Sunday. Pick Monday, Wednesday and Friday.
    const generated = await call('post', '/api/v1/owner/clinic/slots/generate', token).send({
      fromDate: '2027-01-04',
      toDate: '2027-01-10',
      weekdays: [1, 3, 5],
      startTime: '10:00',
      endTime: '11:00',
      slotDurationMinutes: 30,
      timezoneOffsetMinutes: 330,
    });
    expect(generated.status).toBe(200);
    expect(generated.body.data).toMatchObject({ created: 6, skipped: 0 });

    const slots = await prisma.clinicSlot.findMany({ where: { shopId: clinic.id }, orderBy: { startsAt: 'asc' } });
    expect(slots).toHaveLength(6);
    expect(slots.map((slot) => slot.startsAt.toISOString())).toEqual([
      '2027-01-04T04:30:00.000Z',
      '2027-01-04T05:00:00.000Z',
      '2027-01-06T04:30:00.000Z',
      '2027-01-06T05:00:00.000Z',
      '2027-01-08T04:30:00.000Z',
      '2027-01-08T05:00:00.000Z',
    ]);

    const repeat = await call('post', '/api/v1/owner/clinic/slots/generate', token).send({
      fromDate: '2027-01-04',
      toDate: '2027-01-10',
      weekdays: [1, 3, 5],
      startTime: '10:00',
      endTime: '11:00',
      slotDurationMinutes: 30,
      timezoneOffsetMinutes: 330,
    });
    expect(repeat.body.data).toMatchObject({ created: 0, skipped: 6 });

    const badRange = await call('post', '/api/v1/owner/clinic/slots/generate', token).send({
      fromDate: '2027-01-10',
      toDate: '2027-01-04',
      weekdays: [1],
      startTime: '10:00',
      endTime: '11:00',
    });
    expect(badRange.status).toBe(422);

    const tooLong = await call('post', '/api/v1/owner/clinic/slots/generate', token).send({
      fromDate: '2027-01-04',
      toDate: '2027-04-10',
      weekdays: [1],
      startTime: '10:00',
      endTime: '11:00',
    });
    expect(tooLong.status).toBe(422);

    const audit = await prisma.auditLog.findFirst({ where: { action: 'clinic.slot.generate', shopId: clinic.id } });
    expect(audit).not.toBeNull();
  });

  it('blocks, unblocks and deletes unbooked slots, and lists them with filters', async () => {
    const owner = await seedUser({ email: 'block.owner@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await seedClinic(owner.id, 'block-clinic');
    const token = (await loginAs(app, owner.email)).accessToken;
    const slot = await seedSlot(clinic.id, istSlot(4, 9, 0));

    const blocked = await call('patch', `/api/v1/owner/clinic/slots/${slot.id}`, token).send({ status: 'BLOCKED' });
    expect(blocked.status).toBe(200);
    expect(blocked.body.data.status).toBe('BLOCKED');

    const publicPage = await call('get', '/api/v1/clinics/block-clinic?days=14');
    expect(publicPage.body.data.slots).toEqual([]);

    const listBlocked = await call('get', '/api/v1/owner/clinic/slots?status=BLOCKED&perPage=10', token);
    expect(listBlocked.body.data.items.map((entry: { id: string }) => entry.id)).toEqual([slot.id]);

    const opened = await call('patch', `/api/v1/owner/clinic/slots/${slot.id}`, token).send({ status: 'OPEN' });
    expect(opened.body.data.status).toBe('OPEN');
    const publicAfter = await call('get', '/api/v1/clinics/block-clinic?days=14');
    expect(publicAfter.body.data.slots.map((entry: { id: string }) => entry.id)).toEqual([slot.id]);

    const removed = await call('delete', `/api/v1/owner/clinic/slots/${slot.id}`, token);
    expect(removed.status).toBe(200);
    expect(await prisma.clinicSlot.count({ where: { id: slot.id } })).toBe(0);

    const removedAgain = await call('delete', `/api/v1/owner/clinic/slots/${slot.id}`, token);
    expect(removedAgain.status).toBe(404);
  });

  it('lets an accepted manager manage slots but blocks order managers and pending invites', async () => {
    const owner = await seedUser({ email: 'team.owner@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await seedClinic(owner.id, 'team-clinic');
    const manager = await seedUser({ email: 'team.manager@example.com', roles: ['STAFF'] });
    const orderManager = await seedUser({ email: 'team.om@example.com', roles: ['STAFF'] });
    const invitee = await seedUser({ email: 'team.invitee@example.com', roles: ['STAFF'] });
    await prisma.staff.create({ data: { shopId: clinic.id, userId: manager.id, role: 'MANAGER', acceptedAt: new Date() } });
    await prisma.staff.create({ data: { shopId: clinic.id, userId: orderManager.id, role: 'ORDER_MANAGER', acceptedAt: new Date() } });
    await prisma.staff.create({ data: { shopId: clinic.id, userId: invitee.id, role: 'MANAGER', acceptedAt: null } });

    const slot = await seedSlot(clinic.id, istSlot(5, 11, 0));
    const managerToken = (await loginAs(app, manager.email)).accessToken;
    const orderToken = (await loginAs(app, orderManager.email)).accessToken;
    const inviteeToken = (await loginAs(app, invitee.email)).accessToken;

    expect((await call('get', '/api/v1/owner/clinic', managerToken)).status).toBe(200);
    expect((await call('get', '/api/v1/owner/clinic/slots', managerToken)).status).toBe(200);
    expect((await call('patch', `/api/v1/owner/clinic/slots/${slot.id}`, managerToken).send({ status: 'BLOCKED' })).status).toBe(200);
    // Only the owner edits the profile.
    expect((await call('put', '/api/v1/owner/clinic', managerToken).send({ consultationFee: 10 })).status).toBe(403);

    expect((await call('get', '/api/v1/owner/clinic', orderToken)).status).toBe(403);
    expect((await call('get', '/api/v1/owner/clinic/slots', orderToken)).status).toBe(403);
    expect((await call('patch', `/api/v1/owner/clinic/slots/${slot.id}`, inviteeToken).send({ status: 'OPEN' })).status).toBe(404);
    expect((await prisma.clinicSlot.findUniqueOrThrow({ where: { id: slot.id } })).status).toBe('BLOCKED');
  });
});

describe('patient booking flow and slot safety', () => {
  it('reserves an open slot once, refuses a second patient, and notifies the clinic', async () => {
    const owner = await seedUser({ email: 'book.owner@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await seedClinic(owner.id, 'book-clinic');
    const slot = await seedSlot(clinic.id, istSlot(2, 10, 0));
    const patientA = await seedUser({ email: 'patient.a@example.com' });
    const patientB = await seedUser({ email: 'patient.b@example.com' });
    const tokenA = (await loginAs(app, patientA.email)).accessToken;
    const tokenB = (await loginAs(app, patientB.email)).accessToken;

    const publicPage = await call('get', '/api/v1/clinics/book-clinic?days=14');
    expect(publicPage.body.data.isAcceptingBookings).toBe(true);
    expect(publicPage.body.data.slots.map((entry: { id: string }) => entry.id)).toEqual([slot.id]);

    const created = await call('post', '/api/v1/bookings', tokenA).send({
      slotId: slot.id,
      patientName: 'Riya Sharma',
      patientPhone: '+919812345672',
      reason: 'Fever for two days',
    });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      status: 'PENDING',
      patientName: 'Riya Sharma',
      fee: 500,
      doctorName: 'Dr. Test Rao',
      specialty: 'General Physician',
      canCancel: true,
      clinic: { id: clinic.id, slug: 'book-clinic' },
    });
    expect(created.body.data.bookingNumber).toMatch(/^BK-\d{6}-\d{4}$/);

    const storedSlot = await prisma.clinicSlot.findUniqueOrThrow({ where: { id: slot.id } });
    expect(storedSlot.status).toBe('BOOKED');
    expect(await prisma.booking.count()).toBe(1);

    const note = await prisma.notification.findFirst({ where: { userId: owner.id, type: 'booking.new' } });
    expect(note?.body).toContain('Riya Sharma');
    const audit = await prisma.auditLog.findFirst({ where: { action: 'booking.create', entityId: created.body.data.id } });
    expect(audit?.actorId).toBe(patientA.id);

    const second = await call('post', '/api/v1/bookings', tokenB).send({
      slotId: slot.id,
      patientName: 'Other Patient',
      patientPhone: '+919800000002',
    });
    expect(second.status).toBe(409);
    expect(await prisma.booking.count()).toBe(1);

    const hidden = await call('get', '/api/v1/clinics/book-clinic?days=14');
    expect(hidden.body.data.slots).toEqual([]);
  });

  it('refuses past, blocked, non-clinic, unapproved and paused bookings and bad input', async () => {
    const owner = await seedUser({ email: 'guard.owner@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await seedClinic(owner.id, 'guard-clinic');
    const pending = await seedClinic((await seedUser({ email: 'guard.pending@example.com', roles: ['SHOP_OWNER'] })).id, 'guard-pending', { status: 'PENDING' });
    const shopOwner = await seedUser({ email: 'guard.shop@example.com', roles: ['SHOP_OWNER'] });
    const shop = await seedShop(shopOwner.id, 'guard-shop');
    const patient = await seedUser({ email: 'guard.patient@example.com' });
    const token = (await loginAs(app, patient.email)).accessToken;

    const futureOpen = await seedSlot(clinic.id, istSlot(2, 12, 0));
    const blocked = await seedSlot(clinic.id, istSlot(2, 12, 30), 'BLOCKED');
    const past = await prisma.clinicSlot.create({
      data: { shopId: clinic.id, startsAt: new Date(Date.now() - 3 * 60 * 60_000), endsAt: new Date(Date.now() - 2 * 60 * 60_000) },
    });
    const pendingSlot = await seedSlot(pending.id, istSlot(2, 12, 0));
    const shopSlot = await seedSlot(shop.id, istSlot(2, 12, 0));

    const body = (slotId: string) => ({ slotId, patientName: 'Test Patient', patientPhone: '+919800000003' });

    const cases: Array<{ label: string; slotId: string; status: number }> = [
      { label: 'past', slotId: past.id, status: 400 },
      { label: 'blocked', slotId: blocked.id, status: 409 },
      { label: 'pending clinic', slotId: pendingSlot.id, status: 404 },
      { label: 'ordinary shop', slotId: shopSlot.id, status: 404 },
      { label: 'unknown slot', slotId: 'missing-slot', status: 404 },
    ];
    for (const entry of cases) {
      const response = await call('post', '/api/v1/bookings', token).send(body(entry.slotId));
      expect({ case: entry.label, status: response.status }).toEqual({ case: entry.label, status: entry.status });
    }

    const badInput = await call('post', '/api/v1/bookings', token).send({ slotId: futureOpen.id, patientName: 'A' });
    expect(badInput.status).toBe(422);

    await prisma.clinicProfile.update({ where: { shopId: clinic.id }, data: { isAcceptingBookings: false } });
    const paused = await call('post', '/api/v1/bookings', token).send(body(futureOpen.id));
    expect(paused.status).toBe(400);
    await prisma.clinicProfile.update({ where: { shopId: clinic.id }, data: { isAcceptingBookings: true } });

    expect(await prisma.booking.count()).toBe(0);
    expect((await prisma.clinicSlot.findUniqueOrThrow({ where: { id: futureOpen.id } })).status).toBe('OPEN');
  });

  it('shows each patient only their own bookings and keeps owner tokens out', async () => {
    const owner = await seedUser({ email: 'own.owner@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await seedClinic(owner.id, 'own-clinic');
    const slotA = await seedSlot(clinic.id, istSlot(3, 10, 0));
    const slotB = await seedSlot(clinic.id, istSlot(3, 10, 30));
    const patientA = await seedUser({ email: 'own.a@example.com' });
    const patientB = await seedUser({ email: 'own.b@example.com' });
    const tokenA = (await loginAs(app, patientA.email)).accessToken;
    const tokenB = (await loginAs(app, patientB.email)).accessToken;
    const ownerToken = (await loginAs(app, owner.email)).accessToken;

    const bookingA = await call('post', '/api/v1/bookings', tokenA).send({ slotId: slotA.id, patientName: 'Patient A', patientPhone: '+919800000010' });
    const bookingB = await call('post', '/api/v1/bookings', tokenB).send({ slotId: slotB.id, patientName: 'Patient B', patientPhone: '+919800000011' });
    expect([bookingA.status, bookingB.status]).toEqual([201, 201]);

    const listA = await call('get', '/api/v1/bookings', tokenA);
    expect(listA.body.data.items.map((entry: { id: string }) => entry.id)).toEqual([bookingA.body.data.id]);
    expect(listA.body.data.pagination.total).toBe(1);

    expect((await call('get', `/api/v1/bookings/${bookingB.body.data.id}`, tokenA)).status).toBe(404);
    expect((await call('get', `/api/v1/bookings/${bookingB.body.data.id}`, ownerToken)).status).toBe(404);
    expect((await call('post', `/api/v1/bookings/${bookingB.body.data.id}/cancel`, tokenA).send({})).status).toBe(404);
    expect((await call('get', '/api/v1/bookings')).status).toBe(401);

    const own = await call('get', `/api/v1/bookings/${bookingA.body.data.id}`, tokenA);
    expect(own.status).toBe(200);
    expect(own.body.data.patientName).toBe('Patient A');
  });

  it('cancels an own booking before it starts, reopens the slot, and refuses a second cancel', async () => {
    const owner = await seedUser({ email: 'cancel.owner@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await seedClinic(owner.id, 'cancel-clinic');
    const slot = await seedSlot(clinic.id, istSlot(3, 11, 0));
    const patientA = await seedUser({ email: 'cancel.a@example.com' });
    const patientB = await seedUser({ email: 'cancel.b@example.com' });
    const tokenA = (await loginAs(app, patientA.email)).accessToken;
    const tokenB = (await loginAs(app, patientB.email)).accessToken;

    const booking = await call('post', '/api/v1/bookings', tokenA).send({ slotId: slot.id, patientName: 'Patient A', patientPhone: '+919800000012' });
    expect(booking.status).toBe(201);

    const cancelled = await call('post', `/api/v1/bookings/${booking.body.data.id}/cancel`, tokenA).send({ reason: 'Out of town' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data).toMatchObject({ status: 'CANCELLED', cancelReason: 'Out of town', canCancel: false });
    expect((await prisma.clinicSlot.findUniqueOrThrow({ where: { id: slot.id } })).status).toBe('OPEN');

    const note = await prisma.notification.findFirst({ where: { userId: owner.id, type: 'booking.cancelled' } });
    expect(note).not.toBeNull();

    const again = await call('post', `/api/v1/bookings/${booking.body.data.id}/cancel`, tokenA).send({});
    expect(again.status).toBe(400);

    // The reopened slot can be taken by another patient.
    const rebooked = await call('post', '/api/v1/bookings', tokenB).send({ slotId: slot.id, patientName: 'Patient B', patientPhone: '+919800000013' });
    expect(rebooked.status).toBe(201);
  });
});

describe('clinic appointment management and tenant checks', () => {
  it('confirms, completes, cancels, rejects and marks no-shows with slot handling', async () => {
    const owner = await seedUser({ email: 'manage.owner@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await seedClinic(owner.id, 'manage-clinic');
    const patient = await seedUser({ email: 'manage.patient@example.com' });
    const ownerToken = (await loginAs(app, owner.email)).accessToken;
    const patientToken = (await loginAs(app, patient.email)).accessToken;

    const book = async (hour: number) => {
      const slot = await seedSlot(clinic.id, istSlot(4, hour, 0));
      const response = await call('post', '/api/v1/bookings', patientToken).send({
        slotId: slot.id,
        patientName: 'Test Patient',
        patientPhone: '+919800000020',
      });
      expect(response.status).toBe(201);
      return { slot, booking: response.body.data as { id: string } };
    };

    // Pending -> confirmed -> completed.
    const first = await book(10);
    const confirmed = await call('patch', `/api/v1/owner/clinic/bookings/${first.booking.id}/status`, ownerToken).send({ status: 'CONFIRMED', note: 'See you at 10.' });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.status).toBe('CONFIRMED');
    expect(confirmed.body.data.confirmedAt).toBeTruthy();
    expect(confirmed.body.data.clinicNote).toBe('See you at 10.');
    expect(await prisma.notification.count({ where: { userId: patient.id, type: 'booking.confirmed' } })).toBe(1);

    const completed = await call('patch', `/api/v1/owner/clinic/bookings/${first.booking.id}/status`, ownerToken).send({ status: 'COMPLETED' });
    expect(completed.body.data.status).toBe('COMPLETED');
    expect(completed.body.data.completedAt).toBeTruthy();
    const closed = await call('patch', `/api/v1/owner/clinic/bookings/${first.booking.id}/status`, ownerToken).send({ status: 'CANCELLED', reason: 'Too late' });
    expect(closed.status).toBe(400);

    // Cancel needs a reason and reopens the slot.
    const second = await book(11);
    const noReason = await call('patch', `/api/v1/owner/clinic/bookings/${second.booking.id}/status`, ownerToken).send({ status: 'CANCELLED' });
    expect(noReason.status).toBe(400);
    const cancelled = await call('patch', `/api/v1/owner/clinic/bookings/${second.booking.id}/status`, ownerToken).send({ status: 'CANCELLED', reason: 'Doctor is unwell' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.cancelReason).toBe('Doctor is unwell');
    expect((await prisma.clinicSlot.findUniqueOrThrow({ where: { id: second.slot.id } })).status).toBe('OPEN');

    // Reject reopens the slot too.
    const third = await book(12);
    const rejected = await call('patch', `/api/v1/owner/clinic/bookings/${third.booking.id}/status`, ownerToken).send({ status: 'REJECTED', reason: 'Not available' });
    expect(rejected.body.data.status).toBe('REJECTED');
    expect((await prisma.clinicSlot.findUniqueOrThrow({ where: { id: third.slot.id } })).status).toBe('OPEN');

    // Confirmed -> no-show keeps the slot closed.
    const fourth = await book(13);
    await call('patch', `/api/v1/owner/clinic/bookings/${fourth.booking.id}/status`, ownerToken).send({ status: 'CONFIRMED' });
    const noShow = await call('patch', `/api/v1/owner/clinic/bookings/${fourth.booking.id}/status`, ownerToken).send({ status: 'NO_SHOW' });
    expect(noShow.body.data.status).toBe('NO_SHOW');
    expect((await prisma.clinicSlot.findUniqueOrThrow({ where: { id: fourth.slot.id } })).status).toBe('BOOKED');

    // A booked slot cannot be blocked or deleted.
    const blockBooked = await call('patch', `/api/v1/owner/clinic/slots/${fourth.slot.id}`, ownerToken).send({ status: 'BLOCKED' });
    const deleteBooked = await call('delete', `/api/v1/owner/clinic/slots/${fourth.slot.id}`, ownerToken);
    expect([blockBooked.status, deleteBooked.status]).toEqual([400, 409]);

    // The booking keeps the fee from the time of booking after a profile change.
    const feeBefore = await prisma.booking.findUniqueOrThrow({ where: { id: first.booking.id } });
    await call('put', '/api/v1/owner/clinic', ownerToken).send({ consultationFee: 900 });
    const feeAfter = await prisma.booking.findUniqueOrThrow({ where: { id: first.booking.id } });
    expect(Number(feeAfter.fee)).toBe(Number(feeBefore.fee));
    expect(await prisma.booking.count()).toBe(4);
  });

  it('lists clinic appointments, filters by status, and lets accepted managers confirm', async () => {
    const owner = await seedUser({ email: 'list.owner@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await seedClinic(owner.id, 'list-clinic');
    const manager = await seedUser({ email: 'list.manager@example.com', roles: ['STAFF'] });
    await prisma.staff.create({ data: { shopId: clinic.id, userId: manager.id, role: 'MANAGER', acceptedAt: new Date() } });
    const patient = await seedUser({ email: 'list.patient@example.com' });
    const ownerToken = (await loginAs(app, owner.email)).accessToken;
    const managerToken = (await loginAs(app, manager.email)).accessToken;
    const patientToken = (await loginAs(app, patient.email)).accessToken;

    const slotA = await seedSlot(clinic.id, istSlot(5, 10, 0));
    const slotB = await seedSlot(clinic.id, istSlot(5, 10, 30));
    const first = await call('post', '/api/v1/bookings', patientToken).send({ slotId: slotA.id, patientName: 'First Patient', patientPhone: '+919800000030' });
    const second = await call('post', '/api/v1/bookings', patientToken).send({ slotId: slotB.id, patientName: 'Second Patient', patientPhone: '+919800000031' });

    const listed = await call('get', '/api/v1/owner/clinic/bookings?perPage=10', ownerToken);
    expect(listed.status).toBe(200);
    expect(listed.body.data.pagination.total).toBe(2);
    expect(listed.body.data.items.map((entry: { id: string }) => entry.id).sort()).toEqual(
      [first.body.data.id, second.body.data.id].sort(),
    );

    const confirmed = await call('patch', `/api/v1/owner/clinic/bookings/${first.body.data.id}/status`, managerToken).send({ status: 'CONFIRMED' });
    expect(confirmed.status).toBe(200);
    const pendingOnly = await call('get', '/api/v1/owner/clinic/bookings?status=PENDING', ownerToken);
    expect(pendingOnly.body.data.items.map((entry: { id: string }) => entry.id)).toEqual([second.body.data.id]);

    const single = await call('get', `/api/v1/owner/clinic/bookings/${first.body.data.id}`, managerToken);
    expect(single.status).toBe(200);
    expect(single.body.data.patient.email).toBe('list.patient@example.com');

    const badStatus = await call('patch', `/api/v1/owner/clinic/bookings/${first.body.data.id}/status`, ownerToken).send({ status: 'PENDING' });
    expect(badStatus.status).toBe(422);
  });

  it('never lets one clinic read or change another clinic’s profile, slots or bookings', async () => {
    const ownerA = await seedUser({ email: 'iso.a@example.com', roles: ['SHOP_OWNER'] });
    const ownerB = await seedUser({ email: 'iso.b@example.com', roles: ['SHOP_OWNER'] });
    const clinicA = await seedClinic(ownerA.id, 'iso-clinic-a');
    const clinicB = await seedClinic(ownerB.id, 'iso-clinic-b');
    const patient = await seedUser({ email: 'iso.patient@example.com' });
    const tokenA = (await loginAs(app, ownerA.email)).accessToken;
    const tokenB = (await loginAs(app, ownerB.email)).accessToken;
    const patientToken = (await loginAs(app, patient.email)).accessToken;

    const slotA = await seedSlot(clinicA.id, istSlot(6, 10, 0));
    const booking = await call('post', '/api/v1/bookings', patientToken).send({ slotId: slotA.id, patientName: 'Iso Patient', patientPhone: '+919800000040' });
    expect(booking.status).toBe(201);
    const bookingId = booking.body.data.id as string;

    // Owner B works on clinic B only.
    const ownB = await call('get', '/api/v1/owner/clinic', tokenB);
    expect(ownB.body.data.id).toBe(clinicB.id);

    const attempts: Array<{ label: string; run: () => request.Test; expected: number }> = [
      { label: 'read booking', run: () => call('get', `/api/v1/owner/clinic/bookings/${bookingId}`, tokenB), expected: 404 },
      { label: 'confirm booking', run: () => call('patch', `/api/v1/owner/clinic/bookings/${bookingId}/status`, tokenB).send({ status: 'CONFIRMED' }), expected: 404 },
      { label: 'block slot', run: () => call('patch', `/api/v1/owner/clinic/slots/${slotA.id}`, tokenB).send({ status: 'BLOCKED' }), expected: 404 },
      { label: 'delete slot', run: () => call('delete', `/api/v1/owner/clinic/slots/${slotA.id}`, tokenB), expected: 404 },
    ];
    for (const attempt of attempts) {
      const response = await attempt.run();
      expect({ attempt: attempt.label, status: response.status }).toEqual({ attempt: attempt.label, status: attempt.expected });
    }

    const listB = await call('get', '/api/v1/owner/clinic/bookings', tokenB);
    expect(listB.body.data.items).toEqual([]);
    const slotsB = await call('get', '/api/v1/owner/clinic/slots', tokenB);
    expect(slotsB.body.data.items).toEqual([]);

    // A new slot for owner B belongs to clinic B, not clinic A.
    const createdByB = await call('post', '/api/v1/owner/clinic/slots', tokenB).send({ startsAt: istSlot(6, 12, 0).toISOString() });
    expect(createdByB.status).toBe(201);
    const createdRow = await prisma.clinicSlot.findUniqueOrThrow({ where: { id: createdByB.body.data.id } });
    expect(createdRow.shopId).toBe(clinicB.id);

    // Nothing in clinic A changed.
    expect((await prisma.clinicSlot.findUniqueOrThrow({ where: { id: slotA.id } })).status).toBe('BOOKED');
    const stored = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
    expect(stored.status).toBe('PENDING');
    expect(stored.shopId).toBe(clinicA.id);

    // Owner A still sees the booking and can confirm it.
    const confirmA = await call('patch', `/api/v1/owner/clinic/bookings/${bookingId}/status`, tokenA).send({ status: 'CONFIRMED' });
    expect(confirmA.status).toBe(200);
  });
});
