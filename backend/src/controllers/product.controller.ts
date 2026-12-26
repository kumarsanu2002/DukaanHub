import type { Request, Response } from 'express';
import { AppError } from '../lib/errors';
import { buildPaginationMeta, parsePagination, sendCreated, sendNoContent, sendOk } from '../lib/http';
import { storeImage } from '../services/storage.service';
import { productService } from '../services/product.service';
import type { CreateProductInput, UpdateProductInput } from '../validators/product.schema';

function context(req: Request) {
  return { ip: req.ip, userAgent: req.header('user-agent') };
}

export const productController = {
  async list(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const pagination = parsePagination(req.query as Record<string, unknown>);
    const query = req.query as Record<string, string | undefined>;
    const { items, total } = await productService.list(req.auth.userId, {
      ...pagination,
      search: query.search,
      status: query.status,
      categoryId: query.categoryId,
    });
    sendOk(res, items, buildPaginationMeta(pagination.page, pagination.perPage, total) as unknown as Record<string, unknown>);
  },

  async get(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await productService.get(req.auth.userId, req.params.productId as string));
  },

  async create(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const product = await productService.create(req.auth.userId, req.body as CreateProductInput, context(req));
    sendCreated(res, product);
  },

  async update(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const product = await productService.update(
      req.auth.userId,
      req.params.productId as string,
      req.body as UpdateProductInput,
      context(req),
    );
    sendOk(res, product);
  },

  async remove(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    await productService.remove(req.auth.userId, req.params.productId as string, context(req));
    sendNoContent(res);
  },

  async uploadImages(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) throw AppError.badRequest('Choose at least one image');

    // Ownership and capacity are checked before writing any file.
    await productService.prepareImageUpload(req.auth.userId, req.params.productId as string, files.length);

    const stored = await Promise.all(files.map((file) => storeImage({ buffer: file.buffer, folder: 'products' })));
    const product = await productService.addImages(
      req.auth.userId,
      req.params.productId as string,
      stored.map((entry) => entry.url),
    );
    sendOk(res, product);
  },

  async removeImage(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const product = await productService.removeImage(
      req.auth.userId,
      req.params.productId as string,
      req.params.imageId as string,
    );
    sendOk(res, product);
  },
};
