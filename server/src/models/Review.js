import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema(
  {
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
      default: null
    },
    visit: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Visit',
      default: null
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5
    },
    comment: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 1000
    },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'HIDDEN', 'REJECTED'],
      default: 'PENDING'
    },
    isFeatured: {
      type: Boolean,
      default: false
    },
    moderatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    moderatedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

reviewSchema.index({ property: 1, status: 1, createdAt: -1 });
reviewSchema.index({ status: 1, isFeatured: 1 });
reviewSchema.index(
  { user: 1, booking: 1 },
  {
    unique: true,
    partialFilterExpression: { booking: { $type: 'objectId' } }
  }
);
reviewSchema.index(
  { user: 1, visit: 1 },
  {
    unique: true,
    partialFilterExpression: { visit: { $type: 'objectId' } }
  }
);
reviewSchema.index(
  { user: 1, property: 1 },
  {
    unique: true,
    partialFilterExpression: { booking: null, visit: null }
  }
);

export const Review = mongoose.model('Review', reviewSchema);
