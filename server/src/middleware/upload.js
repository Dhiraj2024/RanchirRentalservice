import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif'
]);

/**
 * Inspects buffer magic bytes to ensure uploaded data is genuinely JPG, PNG, WEBP, or AVIF.
 */
export const isSupportedImageBuffer = (buf) => {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return true;
  }
  // WEBP: "RIFF"...."WEBP"
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return true;
  }
  // AVIF: ...."ftypavif" or "ftypavis"
  const box = buf.subarray(4, 12).toString('ascii');
  if (box === 'ftypavif' || box === 'ftypavis') return true;

  return false;
};

const storage = multer.memoryStorage();

export const uploadImagesMiddleware = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB per image
    files: 10
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      return cb(
        new ApiError(
          400,
          'Only JPG, PNG, WEBP, and AVIF images are allowed. Property videos are not permitted.',
          'INVALID_FILE_TYPE'
        )
      );
    }
    return cb(null, true);
  }
});
