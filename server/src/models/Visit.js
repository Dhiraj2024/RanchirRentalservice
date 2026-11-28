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
      required: true
    },
    property: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Property',
      required: true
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
      mobile: { type: String, required: true, trim: true },
      profession: { type: String, required: true, trim: true },
      peopleCount: { type: Number, required: true, min: 1 },
      finalBookingAround: { type: String, trim: true, default: '' }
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

// Atomic slot reservation: prevents two active holds/bookings for the same property, date & slot
visitSchema.index(
  { property: 1, date: 1, slot: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['HELD', 'PENDING', 'APPROVED', 'COMPLETED'] }
    }
  }
);
visitSchema.index({ user: 1, createdAt: -1 });
visitSchema.index({ status: 1, heldUntil: 1 });
visitSchema.index({ date: 1, status: 1 });

export const Visit = mongoose.model('Visit', visitSchema);
