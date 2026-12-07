import mongoose from 'mongoose';

const propertyImageSchema = new mongoose.Schema(
  {
    url: { type: String, required: true, trim: true },
    publicId: { type: String, trim: true, default: '' },
    order: { type: Number, default: 0 }
  },
  { _id: false }
);

const blockedRangeSchema = new mongoose.Schema(
  {
    from: { type: String, required: true }, // YYYY-MM-DD
    to: { type: String, required: true },   // YYYY-MM-DD
    reason: { type: String, trim: true, default: 'Unavailable' }
  },
  { _id: true }
);

const confirmedRangeSchema = new mongoose.Schema(
  {
    from: { type: String, required: true }, // YYYY-MM-DD
    to: { type: String, required: true },   // YYYY-MM-DD
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'RoomBooking',
      required: true
    }
  },
  { _id: false }
);

const propertySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140
    },
    locality: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Locality',
      required: true
    },
    propertyType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PropertyType',
      required: true
    },
    suitableFor: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SuitableFor'
      }
    ],
    amenities: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Amenity'
      }
    ],
    images: {
      type: [propertyImageSchema],
      default: []
    },
    description: {
      type: String,
      trim: true,
      default: ''
    },
    rating: {
      type: Number,
      min: 0,
      max: 5,
      default: 0
    },
    reviewCount: {
      type: Number,
      min: 0,
      default: 0
    },
    pricePerDay: {
      type: Number,
      required: true,
      min: 1
    },
    checkInTime: {
      type: String,
      required: true,
      trim: true,
      default: '6:00 AM'
    },
    checkOutTime: {
      type: String,
      required: true,
      trim: true,
      default: '6:00 PM'
    },
    availabilityStatus: {
      type: String,
      enum: ['VISIT', 'AVAILABLE', 'BOOKED', 'UPCOMING', 'UNAVAILABLE'],
      default: 'AVAILABLE'
    },
    isFeatured: {
      type: Boolean,
      default: false
    },
    isDeleted: {
      type: Boolean,
      default: false
    },
    blockedRanges: {
      type: [blockedRangeSchema],
      default: []
    },
    confirmedRanges: {
      type: [confirmedRangeSchema],
      default: []
    },
    // Private owner details - NEVER returned on public APIs
    owner: {
      name: { type: String, required: true, trim: true, select: false },
      mobile: { type: String, required: true, trim: true, select: false },
      profession: { type: String, required: true, trim: true, select: false }
    }
  },
  { timestamps: true }
);

propertySchema.index({ locality: 1, availabilityStatus: 1, isDeleted: 1 });
propertySchema.index({ propertyType: 1, pricePerDay: 1 });
propertySchema.index({ isFeatured: 1, createdAt: -1 });
propertySchema.index({ name: 'text', description: 'text' });

export const Property = mongoose.model('Property', propertySchema);
