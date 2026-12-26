import type { Request, Response } from 'express';
import { AppError } from '../lib/errors';
import { sendCreated, sendNoContent, sendOk } from '../lib/http';
import { marketplaceCategoryService, productCategoryService } from '../services/category.service';
import type {
  CreateMarketplaceCategoryInput,
  CreateProductCategoryInput,
  UpdateMarketplaceCategoryInput,
  UpdateProductCategoryInput,
} from '../validators/category.schema';

export const productCategoryController = {
  async list(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await productCategoryService.list(req.auth.userId));
  },

  async create(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendCreated(res, await productCategoryService.create(req.auth.userId, req.body as CreateProductCategoryInput));
  },

  async update(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(
      res,
      await productCategoryService.update(
        req.auth.userId,
        req.params.categoryId as string,
        req.body as UpdateProductCategoryInput,
      ),
    );
  },

  async remove(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    await productCategoryService.remove(req.auth.userId, req.params.categoryId as string);
    sendNoContent(res);
  },
};

export const marketplaceCategoryController = {
  async listPublic(_req: Request, res: Response) {
    sendOk(res, await marketplaceCategoryService.listPublic());
  },

  async listAdmin(_req: Request, res: Response) {
    sendOk(res, await marketplaceCategoryService.listAdmin());
  },

  async create(req: Request, res: Response) {
    sendCreated(res, await marketplaceCategoryService.create(req.body as CreateMarketplaceCategoryInput));
  },

  async update(req: Request, res: Response) {
    sendOk(
      res,
      await marketplaceCategoryService.update(
        req.params.categoryId as string,
        req.body as UpdateMarketplaceCategoryInput,
      ),
    );
  },
};
