import type { Request, Response } from 'express';
import { AppError } from '../lib/errors';
import { sendCreated, sendNoContent, sendOk } from '../lib/http';
import { staffService } from '../services/staff.service';
import type { InviteStaffInput, UpdateStaffInput } from '../validators/staff.schema';

function context(req: Request) {
  return { ip: req.ip, userAgent: req.header('user-agent') };
}

export const staffController = {
  async list(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await staffService.list(req.auth.userId));
  },

  async invite(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendCreated(res, await staffService.invite(req.auth.userId, req.body as InviteStaffInput, context(req)));
  },

  async update(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(
      res,
      await staffService.update(req.auth.userId, req.params.staffId as string, req.body as UpdateStaffInput, context(req)),
    );
  },

  async deactivate(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    await staffService.deactivate(req.auth.userId, req.params.staffId as string, context(req));
    sendNoContent(res);
  },

  async invites(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await staffService.listInvites(req.auth.userId));
  },

  async accept(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await staffService.accept(req.auth.userId, req.params.staffId as string));
  },

  async decline(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    await staffService.decline(req.auth.userId, req.params.staffId as string);
    sendNoContent(res);
  },
};
