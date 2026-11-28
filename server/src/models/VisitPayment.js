import mongoose from 'mongoose';

export const PAYMENT_STATUSES = [
  'PENDING',
  'SUCCESS',
  'REJECTED',
  'REFUND_REQUIRED',
  'REFUND_PENDING',
  'REFUNDED'
];

const usageHistorySchema = new mongoose.Schema(
  {
    visit: { type: mongoose.Schema.Types.ObjectId, ref: 'Visit', required: true },
    property: { type: mongoose.Schema.Types.ObjectId, ref: 'Property', required: true },
    usedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const visitPaymentSchema = new mongoose.Schema(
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
    package: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VisitPackage',
      required: true
    },
    packageName: {
      type: String,
      required: true,
      trim: true
    },
    visitCount: {
      type: Number,
      required: true,
      min: 1
    },
    visitsUsed: {
      type: Number,
      default: 0,
      min: 0
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0
    },
    discount: {
      type: Number,
      default: 0,
      min: 0
    },
    repeatVisitFee: {
      type: Number,
      default: 0,
      min: 0
    },
    finalAmount: {
      type: Number,
      required: true,
      min: 0
    },
    method: {
      type: String,
      enum: ['ONLINE_UPI', 'CASH'],
      default: 'ONLINE_UPI'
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
      default: null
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
    usageHistory: {
      type: [usageHistorySchema],
      default: []
    },
    recordedByAdmin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    notes: {
      type: String,
      trim: true,
      default: ''
    }
  },
  { timestamps: true }
);

visitPaymentSchema.index({ user: 1, createdAt: -1 });
visitPaymentSchema.index({ status: 1, createdAt: -1 });
visitPaymentSchema.index(
  { utr: 1 },
  {
    unique: true,
    partialFilterExpression: {
      utr: { $type: 'string' },
      status: { $in: ['PENDING', 'SUCCESS', 'REFUND_REQUIRED', 'REFUND_PENDING', 'REFUNDED'] }
    }
  }
);

export const VisitPayment = mongoose.model('VisitPayment', visitPaymentSchema);
