import mongoose from 'mongoose';

export const BOOKING_STATUSES = [
  'PENDING',
  'BOOKED',
  'REJECTED',
  'CANCEL_REQUESTED',
  'CANCELLED',
  'EXPIRED'
];

const cancellationSchema = new mongoose.Schema(
  {
    requestedAt: { type: Date, default: null },
    reason: { type: String, trim: true, default: '' },
    decision: {
      type: String,
      enum: ['NONE', 'APPROVED', 'DENIED'],
      default: 'NONE'
    },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    adminNote: { type: String, trim: true, default: '' }
  },
  { _id: false }
);

const roomBookingSchema = new mongoose.Schema(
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
    bookingSource: {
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
    customer: {
      name: { type: String, trim: true, default: '' },
      email: { type: String, trim: true, lowercase: true, default: '' },
      mobile: { type: String, trim: true, default: '' },
      profession: { type: String, trim: true, default: '' },
      peopleCount: { type: Number, min: 1, default: 1 },
      notes: { type: String, trim: true, default: '' }
    },
    offlinePayment: {
      method: {
        type: String,
        enum: ['NONE', 'CASH', 'ONLINE_UPI', 'BANK_TRANSFER'],
        default: 'NONE'
      },
      amountPaid: { type: Number, default: 0, min: 0 },
      status: {
        type: String,
        enum: ['PENDING', 'PAID'],
        default: 'PENDING'
      },
      reference: { type: String, trim: true, default: '' }
    },
    roomPayment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RoomPayment',
      default: null
    },
    checkIn: {
      type: String, // YYYY-MM-DD
      required: true
    },
    checkOut: {
      type: String, // YYYY-MM-DD
      required: true
    },
    days: {
      type: Number,
      required: true,
      min: 1
    },
    pricePerDay: {
      type: Number,
      required: true,
      min: 1
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 1
    },
    checkInTime: {
      type: String,
      required: true,
      trim: true
    },
    checkOutTime: {
      type: String,
      required: true,
      trim: true
    },
    status: {
      type: String,
      enum: BOOKING_STATUSES,
      default: 'PENDING'
    },
    confirmedAt: {
      type: Date,
      default: null
    },
    expiresAt: {
      type: Date,
      default: null
    },
    cancellation: {
      type: cancellationSchema,
      default: () => ({})
    }
  },
  { timestamps: true }
);

roomBookingSchema.index({ property: 1, checkIn: 1, checkOut: 1 });
roomBookingSchema.index({ user: 1, createdAt: -1 });
roomBookingSchema.index({ bookingSource: 1, createdAt: -1 });
roomBookingSchema.index({ status: 1, expiresAt: 1 });

export const RoomBooking = mongoose.model('RoomBooking', roomBookingSchema);
