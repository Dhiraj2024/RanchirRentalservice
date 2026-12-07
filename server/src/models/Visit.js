import mongoose from 'mongoose';

export const VISIT_STATUSES = [
  'HELD',
  'PENDING',
  'APPROVED',
  'REJECTED',
  'COMPLETED',
  'EXPIRED',
  'CANCELLED'
];

export const VISIT_SLOTS = [
  { slot: 1, label: '9 AM – 10 AM' },
  { slot: 2, label: '10 AM – 11 AM' },
  { slot: 3, label: '11 AM – 12 PM' },
  { slot: 4, label: '12 PM – 1 PM' },
  { slot: 5, label: '1 PM – 2 PM' },
  { slot: 6, label: '2 PM – 3 PM' },
  { slot: 7, label: '3 PM – 4 PM' },
  { slot: 8, label: '4 PM – 5 PM' },
  { slot: 9, label: '5 PM – 6 PM' }
];

const visitSchema = new mongoose.Schema(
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
      default: null
    },
    visitSource: {
      type: String,
      enum: ['ONLINE', 'OFFLINE'],
      default: 'ONLINE'
    },
    property: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Property',
      required: true
    },
    additionalProperties: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Property'
      }
    ],
    properties: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Property'
      }
    ],
    propertyCount: {
      type: Number,
      default: 1,
      min: 1
    },
    totalCharges: {
      type: Number,
      default: 0,
      min: 0
    },
    isLocked: {
      type: Boolean,
      default: false
    },
    visitPayment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VisitPayment',
      default: null
    },
    package: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VisitPackage',
      default: null
    },
    date: {
      type: String, // YYYY-MM-DD
      required: true
    },
    slot: {
      type: Number,
      required: true,
      min: 1,
      max: 9
    },
    slotLabel: {
      type: String,
      required: true,
      trim: true
    },
    status: {
      type: String,
      enum: VISIT_STATUSES,
      default: 'HELD'
    },
    heldUntil: {
      type: Date,
      default: null
    },
    customer: {
      name: { type: String, required: true, trim: true },
      email: { type: String, trim: true, lowercase: true, default: '' },
      mobile: { type: String, required: true, trim: true },
      profession: { type: String, required: true, trim: true },
      peopleCount: { type: Number, required: true, min: 1 },
      finalBookingAround: { type: String, trim: true, default: '' }
    },
    offlinePayment: {
      method: {
        type: String,
        enum: ['NONE', 'CASH', 'ONLINE_UPI', 'BANK_TRANSFER'],
        default: 'NONE'
      },
      amount: { type: Number, default: 0, min: 0 },
      status: {
        type: String,
        enum: ['UNPAID', 'PAID'],
        default: 'UNPAID'
      },
      notes: { type: String, trim: true, default: '' }
    },
    isRepeatVisit: {
      type: Boolean,
      default: false
    },
    repeatVisitFee: {
      type: Number,
      default: 0
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    approvedAt: {
      type: Date,
      default: null
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: ''
    },
    cancellationReason: {
      type: String,
      trim: true,
      default: ''
    }
  },
  { timestamps: true }
);

// Keep normalized properties[] and propertyCount in sync before validation & indexing
visitSchema.pre('validate', function syncPropertiesArray(next) {
  const seen = new Set();
  const merged = [];
  const rawList = [this.property, ...(this.additionalProperties || []), ...(this.properties || [])];
  for (const item of rawList) {
    if (!item) continue;
    const str = item.toString();
    if (!seen.has(str)) {
      seen.add(str);
      merged.push(item);
    }
  }
  this.properties = merged;
  this.propertyCount = Math.max(1, merged.length);
  next();
});

// Atomic slot reservation: prevents double-booking ANY property in properties[] for the same date & slot
visitSchema.index(
  { properties: 1, date: 1, slot: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['HELD', 'PENDING', 'APPROVED', 'COMPLETED'] }
    }
  }
);
visitSchema.index({ user: 1, createdAt: -1 });
visitSchema.index({ visitSource: 1, createdAt: -1 });
visitSchema.index({ status: 1, heldUntil: 1 });
visitSchema.index({ date: 1, status: 1 });

export const Visit = mongoose.model('Visit', visitSchema);
