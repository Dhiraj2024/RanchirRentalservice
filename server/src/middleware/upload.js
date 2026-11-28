import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif'
]);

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
