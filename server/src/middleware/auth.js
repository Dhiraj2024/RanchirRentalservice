import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { forbidden, unauthorized } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const extractTokenFromRequest = (req) => {
  if (req.cookies?.token) {
    return req.cookies.token;
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
};

export const authenticate = asyncHandler(async (req, _res, next) => {
  const token = extractTokenFromRequest(req);
  if (!token) {
    throw unauthorized('Please log in to continue', 'AUTH_REQUIRED');
  }

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw unauthorized('Invalid or expired session. Please log in again.', 'INVALID_TOKEN');
  }

  const user = await User.findById(payload.sub);
  if (!user || user.status === 'deleted') {
    throw unauthorized('Account no longer exists', 'USER_NOT_FOUND');
  }
  if (user.status === 'blocked') {
    throw forbidden('Your account has been blocked by the administrator', 'ACCOUNT_BLOCKED');
  }

  req.user = user;
  next();
});
