import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { ApiError, conflict, forbidden, notFound, unauthorized } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { issueOtp, verifyOtpCode, consumeResetToken } from '../services/otp.service.js';
import { recordAudit } from '../services/audit.service.js';
import { createAndEmitAdminNotification } from '../services/notification.service.js';

const MAX_FAILED_LOGINS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

const sanitizeUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  mobile: user.mobile,
  role: user.role,
  status: user.status,
  emailVerified: user.emailVerified,
  lastLoginAt: user.lastLoginAt,
  createdAt: user.createdAt
});

const signToken = (user) =>
  jwt.sign(
    { sub: user._id.toString(), role: user.role, ver: user.tokenVersion ?? 0 },
    env.jwtSecret,
    {
      expiresIn: env.jwtExpiresIn,
      algorithm: 'HS256'
    }
  );

const setAuthCookie = (res, token) => {
  res.cookie('token', token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
};

export const register = asyncHandler(async (req, res) => {
  const { name, email, mobile, password } = req.body;

  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role === 'admin') {
      throw forbidden('This email address is reserved and cannot be registered', 'RESERVED_EMAIL');
    }
    throw conflict('An account with this email already exists', 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(password, 12);

  // Role is hardcoded to 'user' on the backend regardless of request payload
  const user = await User.create({
    name,
    email,
    mobile,
    passwordHash,
    role: 'user',
    status: 'active'
  });

  await createAndEmitAdminNotification({
    type: 'USER_REGISTERED',
    socketEvent: 'user:registered',
    title: 'New Customer Registered',
    message: `${user.name} (${user.mobile}) registered an account.`,
    data: { refType: 'User', refId: user._id.toString(), url: '/admin/customers' },
    requiresAction: false
  });

  await recordAudit({
    actor: user._id,
    actorRole: 'user',
    action: 'USER_REGISTERED',
    entityType: 'User',
    entityId: user._id.toString(),
    after: { email: user.email, role: user.role },
    req
  });

  const token = signToken(user);
  setAuthCookie(res, token);

  res.status(201).json({
    success: true,
    message: 'Registration successful',
    data: { user: sanitizeUser(user), token }
  });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || user.status === 'deleted') {
    throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  if (user.status === 'blocked') {
    throw forbidden('Your account has been blocked by the administrator', 'ACCOUNT_BLOCKED');
  }

  if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
    const minutesLeft = Math.ceil((user.lockUntil.getTime() - Date.now()) / 60000);
    throw new ApiError(
      429,
      `Account temporarily locked due to repeated failed attempts. Try again in ${minutesLeft} minute(s).`,
      'ACCOUNT_LOCKED'
    );
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    user.failedLoginCount += 1;
    if (user.failedLoginCount >= MAX_FAILED_LOGINS) {
      user.lockUntil = new Date(Date.now() + LOCK_DURATION_MS);
    }
    await user.save();
    throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  user.failedLoginCount = 0;
  user.lockUntil = null;
  user.lastLoginAt = new Date();
  await user.save();

  const token = signToken(user);
  setAuthCookie(res, token);

  res.json({
    success: true,
    message: 'Login successful',
    data: { user: sanitizeUser(user), token }
  });
});

export const logout = asyncHandler(async (req, res) => {
  const cookieToken = req.cookies?.token;
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const token = cookieToken || bearerToken;

  if (token) {
    try {
      const payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
      if (payload?.sub) {
        await User.updateOne({ _id: payload.sub }, { $inc: { tokenVersion: 1 } });
      }
    } catch {
      // Ignore invalid/expired token during logout
    }
  }

  res.clearCookie('token', {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax'
  });

  res.json({
    success: true,
    message: 'Logged out successfully'
  });
});

export const me = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: { user: sanitizeUser(req.user) }
  });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email, status: { $ne: 'deleted' } });

  if (user && user.status !== 'blocked') {
    await issueOtp({
      email: user.email,
      purpose: 'FORGOT_PASSWORD',
      enforceCooldown: true
    });
  }

  res.json({
    success: true,
    message: 'If an account exists for this email, a 6-digit OTP has been sent.'
  });
});

export const resendOtp = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email, status: { $ne: 'deleted' } });

  if (user && user.status !== 'blocked') {
    await issueOtp({
      email: user.email,
      purpose: 'FORGOT_PASSWORD',
      enforceCooldown: true
    });
  }

  res.json({
    success: true,
    message: 'If an account exists for this email, a fresh OTP has been sent.'
  });
});

export const verifyOtp = asyncHandler(async (req, res) => {
  const { email, otp } = req.body;
  const result = await verifyOtpCode({
    email,
    purpose: 'FORGOT_PASSWORD',
    otp,
    issueResetToken: true
  });

  res.json({
    success: true,
    message: 'OTP verified successfully',
    data: { resetToken: result.resetToken }
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { email, resetToken, newPassword } = req.body;

  await consumeResetToken({
    email,
    purpose: 'FORGOT_PASSWORD',
    resetToken
  });

  const user = await User.findOne({ email, status: { $ne: 'deleted' } });
  if (!user) {
    throw notFound('Account not found', 'USER_NOT_FOUND');
  }

  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.failedLoginCount = 0;
  user.lockUntil = null;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  await recordAudit({
    actor: user._id,
    actorRole: user.role,
    action: 'PASSWORD_RESET',
    entityType: 'User',
    entityId: user._id.toString(),
    req
  });

  res.json({
    success: true,
    message: 'Password reset successful. Please log in with your new password.'
  });
});
