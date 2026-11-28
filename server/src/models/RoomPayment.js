import mongoose from 'mongoose';
import { PAYMENT_STATUSES } from './VisitPayment.js';

const roomPaymentSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    property: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Property',
      required: true
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RoomBooking',
      required: true
    },
    propertyName: {
      type: String,
      required: true,
      trim: true
    },
    checkIn: {
      type: String,
      required: true
    },
    checkOut: {
      type: String,
      required: true
    },
    pricePerDay: {
      type: Number,
      required: true,
      min: 1
    },
    days: {
      type: Number,
      required: true,
      min: 1
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 1
    },
    utr: {
      type: String,
      trim: true,
      default: null
    },
    rejectedUtrs: {
      type: [String],
      default: []
    },
    status: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'PENDING'
    },
    submittedAt: {
      type: Date,
      default: Date.now
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    verifiedAt: {
      type: Date,
      default: null
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: ''
    },
    conflict: {
      detected: { type: Boolean, default: false },
      conflictingBooking: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'RoomBooking',
        default: null
      },
      detectedAt: { type: Date, default: null }
    }
  },
  { timestamps: true }
);

roomPaymentSchema.index({ user: 1, createdAt: -1 });
roomPaymentSchema.index({ booking: 1 });
roomPaymentSchema.index({ status: 1, createdAt: -1 });
roomPaymentSchema.index(
  { utr: 1 },
  {
    unique: true,
    partialFilterExpression: {
      utr: { $type: 'string' },
      status: { $in: ['PENDING', 'SUCCESS', 'REFUND_REQUIRED', 'REFUND_PENDING', 'REFUNDED'] }
    }
  }
);

export const RoomPayment = mongoose.model('RoomPayment', roomPaymentSchema);
