export class ApiError extends Error {
  constructor(statusCode, message, code = 'ERROR', errors = undefined) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.errors = errors;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

export const badRequest = (message, code = 'BAD_REQUEST', errors) =>
  new ApiError(400, message, code, errors);

export const unauthorized = (message = 'Authentication required', code = 'UNAUTHORIZED') =>
  new ApiError(401, message, code);

export const forbidden = (message = 'Access denied', code = 'FORBIDDEN') =>
  new ApiError(403, message, code);

export const notFound = (message = 'Resource not found', code = 'NOT_FOUND') =>
  new ApiError(404, message, code);

export const conflict = (message, code = 'CONFLICT', errors) =>
  new ApiError(409, message, code, errors);

export const gone = (message, code = 'GONE') =>
  new ApiError(410, message, code);
