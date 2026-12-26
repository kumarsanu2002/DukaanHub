import type { Request, Response } from 'express';
import { AppError } from '../lib/errors';
import { sendCreated, sendOk } from '../lib/http';
import { orderService } from '../services/order.service';
import { storeImage } from '../services/storage.service';
import type {
  CheckoutInput,
  OrderListQuery,
  PaymentProofInput,
  UpdateOrderStatusInput,
} from '../validators/order.schema';

function context(req: Request) {
  return { ip: req.ip, userAgent: req.header('user-agent') };
}

export const orderController = {
  async checkoutSummary(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const { deliveryMethod, couponCode } = req.query as { deliveryMethod: 'DELIVERY' | 'PICKUP'; couponCode?: string };
    sendOk(res, await orderService.checkoutSummary(req.auth.userId, deliveryMethod, couponCode));
  },

  async create(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const order = await orderService.checkout(req.auth.userId, req.body as CheckoutInput, context(req));
    sendCreated(res, order);
  },

  async listMine(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await orderService.listCustomerOrders(req.auth.userId, req.query as unknown as OrderListQuery));
  },

  async getMine(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await orderService.getCustomerOrder(req.auth.userId, req.params.orderId as string));
  },

  async cancelMine(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const body = req.body as { reason?: string | null };
    sendOk(
      res,
      await orderService.cancelByCustomer(req.auth.userId, req.params.orderId as string, body.reason, context(req)),
    );
  },

  async submitPaymentProof(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const file = req.file;
    if (!file) throw AppError.badRequest('Attach a screenshot of the payment');

    // Ownership and payment state are checked before anything is written.
    await orderService.preparePaymentProof(req.auth.userId, req.params.orderId as string);
    const stored = await storeImage({ buffer: file.buffer, folder: 'payments' });

    const order = await orderService.attachPaymentProof(
      req.auth.userId,
      req.params.orderId as string,
      stored.url,
      req.body as PaymentProofInput,
      context(req),
    );
    sendCreated(res, order);
  },

  async listForShop(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await orderService.listOwnerOrders(req.auth.userId, req.query as unknown as OrderListQuery));
  },

  async getForShop(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await orderService.getOwnerOrder(req.auth.userId, req.params.orderId as string));
  },

  async updateStatus(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(
      res,
      await orderService.updateStatus(
        req.auth.userId,
        req.params.orderId as string,
        req.body as UpdateOrderStatusInput,
        context(req),
      ),
    );
  },

  async verifyPayment(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const body = req.body as { note?: string | null };
    sendOk(
      res,
      await orderService.verifyPayment(req.auth.userId, req.params.orderId as string, body.note, context(req)),
    );
  },

  async rejectPayment(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const body = req.body as { reason: string };
    sendOk(
      res,
      await orderService.rejectPayment(req.auth.userId, req.params.orderId as string, body.reason, context(req)),
    );
  },
};
