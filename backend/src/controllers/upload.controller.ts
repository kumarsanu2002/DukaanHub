import type { Request, Response } from 'express';
import { AppError } from '../lib/errors';
import { sendCreated } from '../lib/http';
import { storeImage } from '../services/storage.service';

export const uploadController = {
  async image(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    if (!req.file) throw AppError.badRequest('Choose an image to upload');

    const stored = await storeImage({
      buffer: req.file.buffer,
      folder: req.auth.userId,
    });
    sendCreated(res, { url: stored.url });
  },
};
