import { forbidden } from '../utils/ApiError.js';

export const requireRole = (...allowedRoles) => (req, _res, next) => {
  if (!req.user) {
    return next(forbidden('Access denied', 'FORBIDDEN'));
  }
  if (!allowedRoles.includes(req.user.role)) {
    return next(forbidden('You do not have permission to perform this action', 'FORBIDDEN'));
  }
  return next();
};
