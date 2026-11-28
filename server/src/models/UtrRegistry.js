import mongoose from 'mongoose';

// Cross-collection uniqueness lock for active 12-digit UTRs across VisitPayment and RoomPayment
const utrRegistrySchema = new mongoose.Schema(
  {
    utr: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    paymentType: {
      type: String,
      enum: ['VISIT', 'ROOM'],
      required: true
    },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    }
  },
  { timestamps: true }
);

export const UtrRegistry = mongoose.model('UtrRegistry', utrRegistrySchema);
