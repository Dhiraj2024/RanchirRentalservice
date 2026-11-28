import mongoose from 'mongoose';

const otpSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true
    },
    purpose: {
      type: String,
      enum: ['FORGOT_PASSWORD', 'ADMIN_EMAIL_CHANGE'],
      required: true
    },
    otpHash: {
      type: String,
      required: true,
      select: false
    },
    attempts: {
      type: Number,
      default: 0
    },
    maxAttempts: {
      type: Number,
      default: 5
    },
    expiresAt: {
      type: Date,
      required: true
    },
    lastSentAt: {
      type: Date,
      default: Date.now
    },
    consumed: {
      type: Boolean,
      default: false
    },
    resetTokenHash: {
      type: String,
      default: null,
      select: false
    },
    resetTokenExpiresAt: {
      type: Date,
      default: null
    },
    purgeAt: {
      type: Date,
      required: true
    }
  },
  { timestamps: true }
);

otpSchema.index({ email: 1, purpose: 1, createdAt: -1 });
otpSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

export const Otp = mongoose.model('Otp', otpSchema);
