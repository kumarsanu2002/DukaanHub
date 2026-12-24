import { Prisma } from '@prisma/client';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { slugify } from '../lib/slug';
import { recordAudit } from './audit.service';
import { planAccess } from './subscription.service';
import type { CreateProductInput, UpdateProductInput } from '../validators/product.schema';

const productInclude = {
  category: { select: { id: true, name: true, slug: true } },
  images: { orderBy: { sortOrder: 'asc' as const } },
  variants: { orderBy: { name: 'asc' as const } },
} satisfies Prisma.ProductInclude;

type ProductWithRelations = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

function serializeProduct(product: ProductWithRelations) {
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    price: Number(product.price),
    compareAtPrice: product.compareAtPrice ? Number(product.compareAtPrice) : null,
    sku: product.sku,
    stockQuantity: product.stockQuantity,
    trackInventory: product.trackInventory,
    taxPercent: Number(product.taxPercent),
    isActive: product.isActive,
    isFeatured: product.isFeatured,
    category: product.category,
    images: product.images.map((image) => ({ id: image.id, url: image.url, alt: image.alt, sortOrder: image.sortOrder })),
    variants: product.variants.map((variant) => ({
      id: variant.id,
      name: variant.name,
      value: variant.value,
      price: variant.price ? Number(variant.price) : null,
      stockQuantity: variant.stockQuantity,
      sku: variant.sku,
    })),
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

/** Light shop lookup for product work. Always scoped to the signed-in owner. */
async function ownedShop(userId: string) {
  const shop = await prisma.shop.findFirst({
    where: { ownerId: userId, deletedAt: null },
    select: {
      id: true,
      status: true,
      subscription: {
        select: {
          status: true,
          endsAt: true,
          graceEndsAt: true,
          plan: { select: { name: true, productLimit: true } },
        },
      },
    },
  });
  if (!shop) throw AppError.notFound('You do not have a shop yet');
  return shop;
}

async function assertProductLimit(shopId: string, subscription: Awaited<ReturnType<typeof ownedShop>>['subscription']) {
  // Products need an active plan, so a new shop takes a plan before it adds items.
  if (!subscription) {
    throw new AppError(403, 'PLAN_REQUIRED', 'Choose a subscription plan before you add products.');
  }
  const access = planAccess(subscription);
  if (!access.usable) {
    throw new AppError(403, 'PLAN_INACTIVE', 'Your plan has ended. Renew your plan to add new products.');
  }
  const limit = access.productLimit;
  if (limit === null) return;

  const total = await prisma.product.count({ where: { shopId, deletedAt: null } });
  if (total >= limit) {
    throw new AppError(
      403,
      'PLAN_LIMIT_REACHED',
      `Your ${access.planName ?? 'current'} plan allows ${limit} products. Remove a product or upgrade your plan.`,
    );
  }
}

async function assertCategory(shopId: string, categoryId: string | null | undefined) {
  if (!categoryId) return;
  const category = await prisma.productCategory.findFirst({
    where: { id: categoryId, shopId },
    select: { id: true },
  });
  if (!category) throw AppError.badRequest('The selected category does not belong to your shop');
}

async function uniqueProductSlug(shopId: string, name: string, excludeId?: string) {
  const base = slugify(name) || 'product';
  for (let attempt = 1; attempt <= 40; attempt += 1) {
    const slug = attempt === 1 ? base : `${base}-${attempt}`;
    const existing = await prisma.product.findFirst({
      where: { shopId, slug, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
      select: { id: true },
    });
    if (!existing) return slug;
  }
  throw AppError.conflict('Could not create a unique product address');
}

async function findOwnedProduct(userId: string, productId: string) {
  const shop = await ownedShop(userId);
  const product = await prisma.product.findFirst({
    where: { id: productId, shopId: shop.id, deletedAt: null },
    include: productInclude,
  });
  if (!product) throw AppError.notFound('Product not found');
  return { shop, product };
}

export const productService = {
  async list(
    userId: string,
    query: { page: number; perPage: number; skip: number; take: number; search?: string; status?: string; categoryId?: string },
  ) {
    const shop = await ownedShop(userId);

    const where: Prisma.ProductWhereInput = {
      shopId: shop.id,
      deletedAt: null,
      ...(query.status === 'active' ? { isActive: true } : {}),
      ...(query.status === 'inactive' ? { isActive: false } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { sku: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, products, limit] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        include: productInclude,
        orderBy: { createdAt: 'desc' },
        skip: query.skip,
        take: query.take,
      }),
      shop.subscription ? planAccess(shop.subscription).productLimit : null,
    ]);

    return {
      items: products.map(serializeProduct),
      total,
      limit,
    };
  },

  async get(userId: string, productId: string) {
    const { product } = await findOwnedProduct(userId, productId);
    return serializeProduct(product);
  },

  async create(userId: string, input: CreateProductInput, context: { ip?: string; userAgent?: string }) {
    const shop = await ownedShop(userId);
    await assertProductLimit(shop.id, shop.subscription);
    await assertCategory(shop.id, input.categoryId);

    const slug = await uniqueProductSlug(shop.id, input.name);

    const product = await prisma.product.create({
      data: {
        shopId: shop.id,
        categoryId: input.categoryId ?? null,
        name: input.name,
        slug,
        description: input.description ?? null,
        price: input.price,
        compareAtPrice: input.compareAtPrice ?? null,
        sku: input.sku ?? null,
        stockQuantity: input.stockQuantity,
        trackInventory: input.trackInventory,
        taxPercent: input.taxPercent,
        isActive: input.isActive,
        isFeatured: input.isFeatured,
        images: {
          create: input.imageUrls.map((url, index) => ({ url, sortOrder: index })),
        },
        variants: {
          create: input.variants.map((variant) => ({
            name: variant.name,
            value: variant.value,
            price: variant.price ?? null,
            stockQuantity: variant.stockQuantity,
            sku: variant.sku ?? null,
          })),
        },
      },
      include: productInclude,
    });

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'product.create',
      entityType: 'Product',
      entityId: product.id,
      metadata: { name: product.name },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return serializeProduct(product);
  },

  async update(
    userId: string,
    productId: string,
    input: UpdateProductInput,
    context: { ip?: string; userAgent?: string },
  ) {
    const { shop, product } = await findOwnedProduct(userId, productId);

    if (input.categoryId !== undefined) await assertCategory(shop.id, input.categoryId);

    const nextPrice = input.price ?? Number(product.price);
    const nextCompare =
      input.compareAtPrice !== undefined
        ? input.compareAtPrice
        : product.compareAtPrice
          ? Number(product.compareAtPrice)
          : null;
    if (nextCompare !== null && nextCompare <= nextPrice) {
      throw AppError.badRequest('Compare-at price must be higher than the selling price');
    }

    const data: Prisma.ProductUpdateInput = {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.price !== undefined ? { price: input.price } : {}),
      ...(input.compareAtPrice !== undefined ? { compareAtPrice: input.compareAtPrice } : {}),
      ...(input.sku !== undefined ? { sku: input.sku } : {}),
      ...(input.stockQuantity !== undefined ? { stockQuantity: input.stockQuantity } : {}),
      ...(input.trackInventory !== undefined ? { trackInventory: input.trackInventory } : {}),
      ...(input.taxPercent !== undefined ? { taxPercent: input.taxPercent } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
      ...(input.categoryId !== undefined
        ? { category: input.categoryId ? { connect: { id: input.categoryId } } : { disconnect: true } }
        : {}),
    };

    const updated = await prisma.$transaction(async (tx) => {
      if (input.imageUrls) {
        await tx.productImage.deleteMany({ where: { productId: product.id } });
        await tx.productImage.createMany({
          data: input.imageUrls.map((url, index) => ({ productId: product.id, url, sortOrder: index })),
        });
      }
      if (input.variants) {
        await tx.productVariant.deleteMany({ where: { productId: product.id } });
        if (input.variants.length > 0) {
          await tx.productVariant.createMany({
            data: input.variants.map((variant) => ({
              productId: product.id,
              name: variant.name,
              value: variant.value,
              price: variant.price ?? null,
              stockQuantity: variant.stockQuantity,
              sku: variant.sku ?? null,
            })),
          });
        }
      }
      return tx.product.update({ where: { id: product.id }, data, include: productInclude });
    });

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'product.update',
      entityType: 'Product',
      entityId: product.id,
      metadata: { fields: Object.keys(input) },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return serializeProduct(updated);
  },

  async remove(userId: string, productId: string, context: { ip?: string; userAgent?: string }) {
    const { shop, product } = await findOwnedProduct(userId, productId);
    await prisma.product.update({
      where: { id: product.id },
      data: { deletedAt: new Date(), isActive: false },
    });

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'product.delete',
      entityType: 'Product',
      entityId: product.id,
      ip: context.ip,
      userAgent: context.userAgent,
    });
  },

  /** Checks ownership and capacity before any file is written to storage. */
  async prepareImageUpload(userId: string, productId: string, count: number) {
    const { product } = await findOwnedProduct(userId, productId);
    if (product.images.length + count > 6) {
      throw AppError.badRequest('A product can have up to six images');
    }
  },

  async addImages(userId: string, productId: string, urls: string[]) {
    const { product } = await findOwnedProduct(userId, productId);
    if (product.images.length + urls.length > 6) {
      throw AppError.badRequest('A product can have up to six images');
    }

    await prisma.productImage.createMany({
      data: urls.map((url, index) => ({
        productId: product.id,
        url,
        sortOrder: product.images.length + index,
      })),
    });

    const updated = await prisma.product.findUniqueOrThrow({ where: { id: product.id }, include: productInclude });
    return serializeProduct(updated);
  },

  async removeImage(userId: string, productId: string, imageId: string) {
    const { product } = await findOwnedProduct(userId, productId);
    const image = product.images.find((entry) => entry.id === imageId);
    if (!image) throw AppError.notFound('Image not found');

    await prisma.productImage.delete({ where: { id: image.id } });
    const updated = await prisma.product.findUniqueOrThrow({ where: { id: product.id }, include: productInclude });
    return serializeProduct(updated);
  },
};
