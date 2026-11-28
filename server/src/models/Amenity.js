import mongoose from 'mongoose';

const amenitySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: 60
    },
    icon: {
      type: String,
      trim: true,
      default: 'CheckCircle'
    },
    isActive: {
      type: Boolean,
      default: true
    },
    sortOrder: {
      type: Number,
      default: 0
    }
  },
  { timestamps: true }
);

amenitySchema.index({ isActive: 1, sortOrder: 1, name: 1 });

export const Amenity = mongoose.model('Amenity', amenitySchema);
