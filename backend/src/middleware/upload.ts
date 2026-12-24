import multer from 'multer';
import { AppError } from '../lib/errors';

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

/** In-memory upload; the storage service validates bytes before writing. */
export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: 5, fields: 10 },
  fileFilter(_req, file, callback) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.mimetype)) {
      callback(AppError.badRequest('Only JPEG, PNG or WebP images are allowed'));
      return;
    }
    callback(null, true);
  },
});

export { MAX_FILE_BYTES };
