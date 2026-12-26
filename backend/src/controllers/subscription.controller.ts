import type { Request, Response } from 'express';
import type { SubscriptionPaymentStatus } from '@prisma/client';
import { AppError } from '../lib/errors';
import { parsePagination, sendOk } from '../lib/http';
import { subscriptionService } from '../services/subscription.service';
import type { RazorpayOrderInput, RazorpayVerifyInput } from '../validators/subscription.schema';
import type { RazorpayWebhookEvent } from '../services/razorpay.service';

function context(req: Request) {
  return { ip: req.ip, userAgent: req.header('user-agent') };
}

export const subscriptionController = {
  async plans(_req: Request, res: Response) {
    sendOk(res, await subscriptionService.listPlans());
  },

  async mine(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await subscriptionService.getMySubscription(req.auth.userId));
  },

  async razorpayOrder(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const { planId } = req.body as RazorpayOrderInput;
    const order = await subscriptionService.createRazorpayOrder(req.auth.userId, planId, context(req));
    sendOk(res, order);
  },

  async razorpayVerify(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const payment = await subscriptionService.verifyRazorpayPayment(
      req.auth.userId,
      req.body as RazorpayVerifyInput,
      context(req),
    );
    sendOk(res, payment);
  },

  async razorpayWebhook(req: Request, res: Response) {
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    const result = await subscriptionService.handleRazorpayWebhook(
      req.body as RazorpayWebhookEvent,
      rawBody,
      req.header('x-razorpay-signature'),
    );
    sendOk(res, result);
  },

  async adminList(req: Request, res: Response) {
    const { page, perPage, skip, take } = parsePagination(req.query as Record<string, unknown>);
    const status = typeof req.query.status === 'string' ? (req.query.status as SubscriptionPaymentStatus) : undefined;
    const { items, meta } = await subscriptionService.listPayments({ status, page, perPage, skip, take });
    sendOk(res, items, meta as unknown as Record<string, unknown>);
  },

  async adminApprove(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const payment = await subscriptionService.approvePayment(req.auth.userId, req.params.paymentId as string, context(req));
    sendOk(res, payment);
  },

  async adminReject(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const { reason } = req.body as { reason: string };
    const payment = await subscriptionService.rejectPayment(
      req.auth.userId,
      req.params.paymentId as string,
      reason,
      context(req),
    );
    sendOk(res, payment);
  },

  async adminShopDetail(req: Request, res: Response) {
    sendOk(res, await subscriptionService.adminShopDetail(req.params.shopId as string));
  },

  async adminShopFlags(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const shop = await subscriptionService.adminUpdateShopFlags(
      req.auth.userId,
      req.params.shopId as string,
      req.body as { isFeatured?: boolean; isVerified?: boolean },
      context(req),
    );
    sendOk(res, shop);
  },
};
