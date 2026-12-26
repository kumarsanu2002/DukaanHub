import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import type { AddressInput } from '../validators/address.schema';

function serialize(address: {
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
}) {
  return { ...address };
}

async function findOwned(userId: string, addressId: string) {
  const address = await prisma.customerAddress.findFirst({ where: { id: addressId, userId, deletedAt: null } });
  if (!address) throw AppError.notFound('Address not found');
  return address;
}

export const addressService = {
  async list(userId: string) {
    const rows = await prisma.customerAddress.findMany({
      where: { userId, deletedAt: null },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map(serialize);
  },

  async create(userId: string, input: AddressInput) {
    const count = await prisma.customerAddress.count({ where: { userId, deletedAt: null } });
    if (count >= 10) throw AppError.badRequest('You can save up to 10 addresses');
    const isDefault = input.isDefault === true || count === 0;
    const created = await prisma.$transaction(async (tx) => {
      if (isDefault) await tx.customerAddress.updateMany({ where: { userId, deletedAt: null }, data: { isDefault: false } });
      return tx.customerAddress.create({
        data: {
          userId,
          label: input.label?.trim() || 'Home',
          recipientName: input.recipientName,
          phone: input.phone,
          line1: input.line1,
          line2: input.line2 ?? null,
          city: input.city,
          state: input.state,
          postalCode: input.postalCode,
          isDefault,
        },
      });
    });
    return serialize(created);
  },

  async update(userId: string, addressId: string, input: Partial<AddressInput>) {
    const existing = await findOwned(userId, addressId);
    const updated = await prisma.$transaction(async (tx) => {
      if (input.isDefault === true) {
        await tx.customerAddress.updateMany({ where: { userId, deletedAt: null, NOT: { id: existing.id } }, data: { isDefault: false } });
      }
      return tx.customerAddress.update({
        where: { id: existing.id },
        data: {
          ...(input.label !== undefined ? { label: input.label.trim() || 'Home' } : {}),
          ...(input.recipientName !== undefined ? { recipientName: input.recipientName } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.line1 !== undefined ? { line1: input.line1 } : {}),
          ...(input.line2 !== undefined ? { line2: input.line2 ?? null } : {}),
          ...(input.city !== undefined ? { city: input.city } : {}),
          ...(input.state !== undefined ? { state: input.state } : {}),
          ...(input.postalCode !== undefined ? { postalCode: input.postalCode } : {}),
          ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
        },
      });
    });
    return serialize(updated);
  },

  async remove(userId: string, addressId: string) {
    const existing = await findOwned(userId, addressId);
    await prisma.customerAddress.update({ where: { id: existing.id }, data: { deletedAt: new Date(), isDefault: false } });
    if (existing.isDefault) {
      const next = await prisma.customerAddress.findFirst({
        where: { userId, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      if (next) await prisma.customerAddress.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  },
};
