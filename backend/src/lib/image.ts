import { AppError } from './errors';

export type ImageType = { mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' };

/**
 * Detects the real image type from file bytes. The client-provided MIME type is
 * not trusted, and SVG is rejected because it can carry script.
 */
export function detectImageType(buffer: Buffer): ImageType {
  if (buffer.length < 12) throw AppError.badRequest('The image file is empty or too small');

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((byte, index) => buffer[index] === byte)) {
    return { mime: 'image/png', ext: 'png' };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  throw AppError.badRequest('Only JPEG, PNG or WebP images are allowed');
}
