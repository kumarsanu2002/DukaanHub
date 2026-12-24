import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { recordAudit } from './audit.service';
import { notificationService } from './notification.service';
import { shopService } from './shop.service';
import { planAccess } from './subscription.service';
import type { InviteStaffInput, UpdateStaffInput } from '../validators/staff.schema';

const staffInclude = {
  user: { select: { id: true, fullName: true, email: true, phone: true, isActive: true } },
} as const;

function serializeStaff(row: {
  id: string;
  role: 'MANAGER' | 'ORDER_MANAGER' | 'DELIVERY';
  isActive: boolean;
  invitedAt: Date;
  acceptedAt: Date | null;
  user: { id: string; fullName: string; email: string; phone: string | null; isActive: boolean };
}) {
  return {
    id: row.id,
    role: row.role,
    isActive: row.isActive,
    invitedAt: row.invitedAt,
    acceptedAt: row.acceptedAt,
    status: row.acceptedAt ? (row.isActive ? 'ACTIVE' : 'INACTIVE') : 'INVITED',
    user: {
      id: row.user.id,
      fullName: row.user.fullName,
      email: row.user.email,
      phone: row.user.phone,
      isActive: row.user.isActive,
    },
  };
}

async function ownedShopWithLimit(userId: string) {
  const shop = await shopService.getOwnedShop(userId);
  const access = planAccess(shop.subscription);
  return {
    shop,
    staffLimit: access.staffLimit,
    hasPlan: Boolean(shop.subscription),
    planInactive: !access.usable,
    planName: access.planName,
  };
}

/** Removes the STAFF role only when no shop still uses this person. */
async function syncStaffRole(userId: string) {
  const remaining = await prisma.staff.count({ where: { userId, isActive: true } });
  if (remaining === 0) {
    await prisma.userRole.deleteMany({ where: { userId, role: 'STAFF' } });
  } else {
    await prisma.userRole.upsert({
      where: { userId_role: { userId, role: 'STAFF' } },
      update: {},
      create: { userId, role: 'STAFF' },
    });
  }
}

export const staffService = {
  async list(userId: string) {
    const shop = await shopService.getOwnedShop(userId);
    const rows = await prisma.staff.findMany({
      where: { shopId: shop.id },
      include: staffInclude,
      orderBy: [{ createdAt: 'asc' }],
    });
    const access = planAccess(shop.subscription);
    return {
      items: rows.map(serializeStaff),
      staffLimit: access.staffLimit,
      planActive: access.usable,
    };
  },

  async invite(userId: string, input: InviteStaffInput, context: { ip?: string; userAgent?: string }) {
    const { shop, staffLimit, hasPlan, planInactive, planName } = await ownedShopWithLimit(userId);
    if (!hasPlan) {
      throw new AppError(403, 'PLAN_REQUIRED', 'Choose a subscription plan before you invite staff.');
    }
    if (planInactive) {
      throw new AppError(403, 'PLAN_INACTIVE', 'Your plan has ended. Renew your plan to invite staff again.');
    }

    const person = await prisma.user.findFirst({
      where: { email: input.email, deletedAt: null, isActive: true },
      select: { id: true, email: true, fullName: true, phone: true, isActive: true, ownedShops: { select: { id: true } } },
    });
    if (!person) {
      throw AppError.notFound('No account uses this email. Ask them to create a DukaanHub account first.');
    }
    if (person.id === userId) throw AppError.badRequest('You cannot invite yourself');
    if (person.ownedShops.length > 0) {
      throw AppError.badRequest('This person already owns a shop and cannot join yours as staff');
    }

    const existing = await prisma.staff.findUnique({
      where: { shopId_userId: { shopId: shop.id, userId: person.id } },
      select: { id: true, acceptedAt: true, isActive: true },
    });
    if (existing) {
      throw AppError.conflict(
        existing.acceptedAt ? 'This person already works in your shop' : 'This person already has an open invite',
      );
    }

    if (staffLimit !== null) {
      const current = await prisma.staff.count({ where: { shopId: shop.id } });
      if (current >= staffLimit) {
        throw new AppError(
          403,
          'PLAN_LIMIT_REACHED',
          `Your ${planName ?? 'current'} plan allows ${staffLimit} staff accounts.`,
        );
      }
    }

    const staff = await prisma.$transaction(async (tx) => {
      const created = await tx.staff.create({
        data: { shopId: shop.id, userId: person.id, role: input.role },
        include: staffInclude,
      });
      await tx.userRole.upsert({
        where: { userId_role: { userId: person.id, role: 'STAFF' } },
        update: {},
        create: { userId: person.id, role: 'STAFF' },
      });
      return created;
    });

    await notificationService.notify({
      userIds: [person.id],
      type: 'staff.invite',
      title: `Invite from ${shop.name}`,
      body: `${shop.name} invited you as ${input.role.toLowerCase().replace('_', ' ')}. Open your staff invites to accept.`,
      data: { shopId: shop.id, staffId: staff.id },
      push: { title: 'Staff invite', body: `Join ${shop.name} on DukaanHub`, url: '/staff/invites' },
    });

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'staff.invite',
      entityType: 'Staff',
      entityId: staff.id,
      metadata: { role: input.role, email: input.email },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return serializeStaff(staff);
  },

  async update(
    userId: string,
    staffId: string,
    input: UpdateStaffInput,
    context: { ip?: string; userAgent?: string },
  ) {
    const shop = await shopService.getOwnedShop(userId);
    const staff = await prisma.staff.findFirst({
      where: { id: staffId, shopId: shop.id },
      include: staffInclude,
    });
    if (!staff) throw AppError.notFound('Staff member not found');

    const updated = await prisma.staff.update({
      where: { id: staff.id },
      data: {
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: staffInclude,
    });

    if (input.isActive === false) await syncStaffRole(staff.userId);

    if (input.isActive !== undefined) {
      await notificationService.notify({
        userIds: [staff.userId],
        type: 'staff.status',
        title: input.isActive ? `You are active at ${shop.name}` : `Your access to ${shop.name} changed`,
        body: input.isActive
          ? 'You can open the staff area again.'
          : 'The shop owner paused your staff access.',
        data: { shopId: shop.id },
      });
    }

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'staff.update',
      entityType: 'Staff',
      entityId: staff.id,
      metadata: { fields: Object.keys(input) },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return serializeStaff(updated);
  },

  async deactivate(userId: string, staffId: string, context: { ip?: string; userAgent?: string }) {
    return this.update(userId, staffId, { isActive: false }, context);
  },

  async listInvites(userId: string) {
    const rows = await prisma.staff.findMany({
      where: { userId, acceptedAt: null, isActive: true, shop: { deletedAt: null } },
      include: { shop: { select: { id: true, name: true, slug: true, logoUrl: true, city: true } } },
      orderBy: { invitedAt: 'desc' },
    });
    return rows.map((row) => ({
      id: row.id,
      role: row.role,
      invitedAt: row.invitedAt,
      shop: row.shop,
    }));
  },

  /** The invite is looked up by the session user, so one person cannot accept another's invite. */
  async accept(userId: string, staffId: string) {
    const invite = await prisma.staff.findFirst({
      where: { id: staffId, userId, isActive: true, shop: { deletedAt: null } },
      include: { shop: { select: { id: true, name: true, ownerId: true } } },
    });
    if (!invite) throw AppError.notFound('Invite not found');
    if (invite.acceptedAt) throw AppError.conflict('This invite is already accepted');

    const staff = await prisma.$transaction(async (tx) => {
      await tx.userRole.upsert({
        where: { userId_role: { userId, role: 'STAFF' } },
        update: {},
        create: { userId, role: 'STAFF' },
      });
      return tx.staff.update({
        where: { id: invite.id },
        data: { acceptedAt: new Date() },
        include: staffInclude,
      });
    });

    await notificationService.notify({
      userIds: [invite.shop.ownerId],
      type: 'staff.accepted',
      title: 'Staff invite accepted',
      body: `${staff.user.fullName} joined ${invite.shop.name} as ${staff.role.toLowerCase().replace('_', ' ')}.`,
      data: { shopId: invite.shop.id, staffId: staff.id },
    });

    return serializeStaff(staff);
  },

  async decline(userId: string, staffId: string) {
    const invite = await prisma.staff.findFirst({
      where: { id: staffId, userId, acceptedAt: null },
      select: { id: true, shopId: true },
    });
    if (!invite) throw AppError.notFound('Invite not found');

    await prisma.staff.delete({ where: { id: invite.id } });
    await syncStaffRole(userId);
    await recordAudit({
      actorId: userId,
      shopId: invite.shopId,
      action: 'staff.decline',
      entityType: 'Staff',
      entityId: invite.id,
    });
  },
};
