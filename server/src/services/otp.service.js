import crypto from 'node:crypto';
import { Otp } from '../models/Otp.js';
import { env } from '../config/env.js';
import { ApiError, badRequest } from '../utils/ApiError.js';
import { sendOtpEmail } from './email.service.js';

const OTP_TTL_MS = 5 * 60 * 1000;          // 5 minutes
const RESEND_COOLDOWN_MS = 60 * 1000;      // 60 seconds
const RESET_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_ATTEMPTS = 5;

const hashSecretValue = (value) => {
  if (!env.jwtSecret) {
    throw new Error('JWT_SECRET must be configured for OTP hashing');
  }
  return crypto
    .createHmac('sha256', env.jwtSecret)
    .update(String(value))
    .digest('hex');
};

const generateSixDigitOtp = () => String(crypto.randomInt(100000, 1000000));

export const issueOtp = async ({ email, purpose, enforceCooldown = false }) => {
  const normalizedEmail = email.toLowerCase().trim();
  const now = new Date();

  const latest = await Otp.findOne({
    email: normalizedEmail,
    purpose,
    consumed: false
  }).sort({ createdAt: -1 });

  if (latest && now.getTime() - latest.lastSentAt.getTime() < RESEND_COOLDOWN_MS) {
    if (enforceCooldown) {
      const waitSeconds = Math.ceil(
        (RESEND_COOLDOWN_MS - (now.getTime() - latest.lastSentAt.getTime())) / 1000
      );
      throw new ApiError(
        429,
        `Please wait ${waitSeconds}s before requesting another OTP`,
        'OTP_COOLDOWN'
      );
    }
  }

  // Invalidate prior active OTPs for same email+purpose
  await Otp.updateMany(
    { email: normalizedEmail, purpose, consumed: false },
    { $set: { consumed: true } }
  );

  const otp = generateSixDigitOtp();
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
  const purgeAt = new Date(now.getTime() + 60 * 60 * 1000);

  await Otp.create({
    email: normalizedEmail,
    purpose,
    otpHash: hashSecretValue(otp),
    attempts: 0,
    maxAttempts: MAX_ATTEMPTS,
    expiresAt,
    lastSentAt: now,
    consumed: false,
    purgeAt
  });

  await sendOtpEmail({ to: normalizedEmail, otp, purpose });
  return { expiresAt };
};

export const verifyOtpCode = async ({ email, purpose, otp, issueResetToken = false }) => {
  const normalizedEmail = email.toLowerCase().trim();
  const record = await Otp.findOne({
    email: normalizedEmail,
    purpose,
    consumed: false
  })
    .select('+otpHash +resetTokenHash')
    .sort({ createdAt: -1 });

  if (!record) {
    throw badRequest('Invalid or expired OTP', 'OTP_INVALID');
  }

  if (record.expiresAt.getTime() < Date.now()) {
    record.consumed = true;
    await record.save();
    throw badRequest('OTP has expired. Please request a new one.', 'OTP_EXPIRED');
  }

  if (record.attempts >= record.maxAttempts) {
    record.consumed = true;
    await record.save();
    throw new ApiError(
      429,
      'Maximum OTP verification attempts exceeded. Please request a new OTP.',
      'OTP_MAX_ATTEMPTS'
    );
  }

  const expectedHash = hashSecretValue(otp);
  const isMatch = crypto.timingSafeEqual(
    Buffer.from(record.otpHash, 'hex'),
    Buffer.from(expectedHash, 'hex')
  );

  if (!isMatch) {
    record.attempts += 1;
    if (record.attempts >= record.maxAttempts) {
      record.consumed = true;
    }
    await record.save();
    const remaining = Math.max(0, record.maxAttempts - record.attempts);
    throw badRequest(
      remaining > 0
        ? `Incorrect OTP. ${remaining} attempt(s) remaining.`
        : 'Maximum OTP attempts exceeded. Please request a new OTP.',
      'OTP_INCORRECT'
    );
  }

  if (!issueResetToken) {
    record.consumed = true;
    await record.save();
    return { verified: true };
  }

  const resetToken = crypto.randomBytes(32).toString('hex');
  record.resetTokenHash = hashSecretValue(resetToken);
  record.resetTokenExpiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
  await record.save();

  return { verified: true, resetToken };
};

export const consumeResetToken = async ({ email, purpose, resetToken }) => {
  const normalizedEmail = email.toLowerCase().trim();
  const record = await Otp.findOne({
    email: normalizedEmail,
    purpose,
    consumed: false,
    resetTokenHash: hashSecretValue(resetToken)
  })
    .select('+resetTokenHash')
    .sort({ createdAt: -1 });

  if (
    !record ||
    !record.resetTokenExpiresAt ||
    record.resetTokenExpiresAt.getTime() < Date.now()
  ) {
    throw badRequest('Invalid or expired password reset session', 'RESET_TOKEN_INVALID');
  }

  record.consumed = true;
  record.resetTokenHash = null;
  record.resetTokenExpiresAt = null;
  await record.save();
  return true;
};
