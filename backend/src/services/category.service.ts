import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { publicShopVisibility } from '../lib/shopVisibility';
import { slugify } from '../lib/slug';
import { shopService } from './shop.service';
import type {
  CreateMarketplaceCategoryInput,
  CreateProductCategoryInput,
  UpdateMarketplaceCategoryInput,
  UpdateProductCategoryInput,
} from '../validators/category.schema';

async function uniqueCategorySlug(shopId: string, name: string, excludeId?: string) {
  const base = slugify(name) || 'category';
  for (let attempt = 1; attempt <= 40; attempt += 1) {
    const slug = attempt === 1 ? base : `${base}-${attempt}`;
    const existing = await prisma.productCategory.findFirst({
      where: { shopId, slug, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
      select: { id: true },
    });
    if (!existing) return slug;
  }
  throw AppError.conflict('Could not create a unique category name');
}

async function uniqueMarketplaceSlug(name: string) {
  const base = slugify(name) || 'category';
  for (let attempt = 1; attempt <= 40; attempt += 1) {
    const slug = attempt === 1 ? base : `${base}-${attempt}`;
    const existing = await prisma.shopCategory.findUnique({ where: { slug }, select: { id: true } });
    if (!existing) return slug;
  }
  throw AppError.conflict('Could not create a unique category slug');
}

export const productCategoryService = {
  async list(userId: string) {
    const shop = await shopService.getOwnedShop(userId);
    const categories = await prisma.productCategory.findMany({
      where: { shopId: shop.id },
      include: { _count: { select: { products: { where: { deletedAt: null } } } } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    return categories.map((category) => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      sortOrder: category.sortOrder,
      isActive: category.isActive,
      productCount: category._count.products,
      createdAt: category.createdAt,
    }));
  },

  async create(userId: string, input: CreateProductCategoryInput) {
    const shop = await shopService.getOwnedShop(userId);
    const slug = await uniqueCategorySlug(shop.id, input.name);
    const category = await prisma.productCategory.create({
      data: { shopId: shop.id, name: input.name, slug, sortOrder: input.sortOrder },
    });
    return { ...category, productCount: 0 };
  },

  async update(userId: string, categoryId: string, input: UpdateProductCategoryInput) {
    const shop = await shopService.getOwnedShop(userId);
    const category = await prisma.productCategory.findFirst({
      where: { id: categoryId, shopId: shop.id },
      select: { id: true, name: true },
    });
    if (!category) throw AppError.notFound('Category not found');

    const slug = input.name ? await uniqueCategorySlug(shop.id, input.name, category.id) : undefined;
    const updated = await prisma.productCategory.update({
      where: { id: category.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(slug ? { slug } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
    return { ...updated, productCount: await prisma.product.count({ where: { categoryId: updated.id, deletedAt: null } }) };
  },

  async remove(userId: string, categoryId: string) {
    const shop = await shopService.getOwnedShop(userId);
    const category = await prisma.productCategory.findFirst({
      where: { id: categoryId, shopId: shop.id },
      select: { id: true },
    });
    if (!category) throw AppError.notFound('Category not found');

    // Products keep working; the relation is set to null by the schema.
    await prisma.productCategory.delete({ where: { id: category.id } });
  },
};

export const marketplaceCategoryService = {
  /** Public taxonomy used by shop registration and, later, marketplace discovery. */
  async listPublic() {
    const categories = await prisma.shopCategory.findMany({
      where: { isActive: true },
      include: {
        _count: {
          select: { shops: { where: { shop: publicShopVisibility() } } },
        },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    return categories.map((category) => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      icon: category.icon,
      description: category.description,
      shopCount: category._count.shops,
    }));
  },

  async listAdmin() {
    return prisma.shopCategory.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  },

  async create(input: CreateMarketplaceCategoryInput) {
    const slug = input.slug ?? (await uniqueMarketplaceSlug(input.name));
    return prisma.shopCategory.create({
      data: {
        name: input.name,
        slug,
        icon: input.icon ?? null,
        description: input.description ?? null,
        sortOrder: input.sortOrder,
        isActive: input.isActive,
      },
    });
  },

  async update(categoryId: string, input: UpdateMarketplaceCategoryInput) {
    const category = await prisma.shopCategory.findUnique({ where: { id: categoryId }, select: { id: true } });
    if (!category) throw AppError.notFound('Category not found');

    return prisma.shopCategory.update({
      where: { id: category.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
  },
};
