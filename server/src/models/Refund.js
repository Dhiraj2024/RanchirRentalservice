import mongoose from 'mongoose';

const refundSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    type: {
      type: String,
      enum: ['VISIT', 'ROOM'],
      required: true
    },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RoomBooking',
      default: null
    },
    visitId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Visit',
      default: null
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    amount: {
      type: Number,
      required: true,
      min: 0
    },
    reason: {
      type: String,
      enum: ['PROPERTY_ALREADY_BOOKED', 'CANCELLATION', 'CUSTOMER_REQUEST', 'OTHER'],
      required: true
    },
    status: {
      type: String,
      enum: ['REQUIRED', 'PENDING', 'REFUNDED'],
      default: 'REQUIRED'
    },
    refundReference: {
      type: String,
      trim: true,
      default: ''
    },
    initiatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    initiatedAt: {
      type: Date,
      default: null
    },
    completedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    completedAt: {
      type: Date,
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

refundSchema.index({ status: 1, createdAt: -1 });
refundSchema.index({ user: 1, createdAt: -1 });
refundSchema.index(
  { bookingId: 1 },
  {
    unique: true,
    partialFilterExpression: { bookingId: { $type: 'objectId' } }
  }
);

export const Refund = mongoose.model('Refund', refundSchema);
