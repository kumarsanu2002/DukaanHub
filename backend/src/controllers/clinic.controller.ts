import type { Request, Response } from 'express';
import { AppError } from '../lib/errors';
import { sendCreated, sendOk } from '../lib/http';
import { clinicService } from '../services/clinic.service';
import { storeImage } from '../services/storage.service';
import type {
  BookingListQuery,
  BookingPaymentProofInput,
  CreateBookingInput,
  CreateClinicInput,
  CreateSalonInput,
  CreateServiceInput,
  CreateSlotInput,
  GenerateSlotsInput,
  OwnerBookingListQuery,
  PublicClinicDetailQuery,
  PublicClinicQuery,
  SlotListQuery,
  UpdateBookingStatusInput,
  UpdateClinicProfileInput,
  UpdateServiceInput,
  UpdateSlotInput,
} from '../validators/clinic.schema';

function context(req: Request) {
  return { ip: req.ip, userAgent: req.header('user-agent') };
}

export const clinicController = {
  // Public
  async listPublic(req: Request, res: Response) {
    const result = await clinicService.listPublic(req.query as unknown as PublicClinicQuery, 'CLINIC');
    sendOk(res, result.items, result.pagination);
  },

  async getPublic(req: Request, res: Response) {
    const result = await clinicService.getPublic(
      req.params.slug as string,
      req.query as unknown as PublicClinicDetailQuery,
      'CLINIC',
    );
    sendOk(res, result);
  },

  // Public salons
  async listPublicSalons(req: Request, res: Response) {
    const result = await clinicService.listPublic(req.query as unknown as PublicClinicQuery, 'SALON');
    sendOk(res, result.items, result.pagination);
  },

  async getPublicSalon(req: Request, res: Response) {
    const result = await clinicService.getPublic(
      req.params.slug as string,
      req.query as unknown as PublicClinicDetailQuery,
      'SALON',
    );
    sendOk(res, result);
  },

  // Owner registration
  async register(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendCreated(res, await clinicService.register(req.auth.userId, req.body as CreateClinicInput, context(req), 'CLINIC'));
  },

  async registerSalon(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendCreated(res, await clinicService.register(req.auth.userId, req.body as CreateSalonInput, context(req), 'SALON'));
  },

  // Owner / clinic or salon team
  async getMine(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await clinicService.getMine(req.auth.userId));
  },

  async updateMine(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(
      res,
      await clinicService.updateProfile(req.auth.userId, req.body as UpdateClinicProfileInput, context(req)),
    );
  },

  // Salon services
  async listServices(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await clinicService.listServices(req.auth.userId));
  },

  async createService(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendCreated(res, await clinicService.createService(req.auth.userId, req.body as CreateServiceInput, context(req)));
  },

  async updateService(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(
      res,
      await clinicService.updateService(
        req.auth.userId,
        req.params.serviceId as string,
        req.body as UpdateServiceInput,
        context(req),
      ),
    );
  },

  async deleteService(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await clinicService.deleteService(req.auth.userId, req.params.serviceId as string, context(req)));
  },

  async listSlots(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await clinicService.listSlots(req.auth.userId, req.query as unknown as SlotListQuery));
  },

  async createSlot(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendCreated(res, await clinicService.createSlot(req.auth.userId, req.body as CreateSlotInput, context(req)));
  },

  async generateSlots(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(
      res,
      await clinicService.generateSlots(req.auth.userId, req.body as GenerateSlotsInput, context(req)),
    );
  },

  async updateSlot(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(
      res,
      await clinicService.updateSlot(
        req.auth.userId,
        req.params.slotId as string,
        req.body as UpdateSlotInput,
        context(req),
      ),
    );
  },

  async deleteSlot(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await clinicService.deleteSlot(req.auth.userId, req.params.slotId as string, context(req)));
  },

  async listOwnerBookings(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(
      res,
      await clinicService.listOwnerBookings(req.auth.userId, req.query as unknown as OwnerBookingListQuery),
    );
  },

  async getOwnerBooking(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await clinicService.getOwnerBooking(req.auth.userId, req.params.bookingId as string));
  },

  async updateBookingStatus(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(
      res,
      await clinicService.updateBookingStatus(
        req.auth.userId,
        req.params.bookingId as string,
        req.body as UpdateBookingStatusInput,
        context(req),
      ),
    );
  },

  async verifyBookingPayment(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const body = req.body as { note?: string | null } | undefined;
    sendOk(
      res,
      await clinicService.verifyBookingPayment(req.auth.userId, req.params.bookingId as string, body?.note, context(req)),
    );
  },

  async rejectBookingPayment(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const body = req.body as { reason: string };
    sendOk(
      res,
      await clinicService.rejectBookingPayment(req.auth.userId, req.params.bookingId as string, body.reason, context(req)),
    );
  },

  // Customer
  async createBooking(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendCreated(res, await clinicService.createBooking(req.auth.userId, req.body as CreateBookingInput, context(req)));
  },

  async listMine(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await clinicService.listMyBookings(req.auth.userId, req.query as unknown as BookingListQuery));
  },

  async getMineBooking(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await clinicService.getMyBooking(req.auth.userId, req.params.bookingId as string));
  },

  async cancelMine(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const body = req.body as { reason?: string | null };
    sendOk(
      res,
      await clinicService.cancelMyBooking(req.auth.userId, req.params.bookingId as string, body?.reason, context(req)),
    );
  },

  async submitBookingPaymentProof(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const file = req.file;
    if (!file) throw AppError.badRequest('Attach a screenshot of the payment');

    // Ownership and payment state are checked before anything is written.
    await clinicService.prepareBookingPaymentProof(req.auth.userId, req.params.bookingId as string);
    const stored = await storeImage({ buffer: file.buffer, folder: 'payments' });

    const booking = await clinicService.attachBookingPaymentProof(
      req.auth.userId,
      req.params.bookingId as string,
      stored.url,
      req.body as BookingPaymentProofInput,
      context(req),
    );
    sendCreated(res, booking);
  },
};
