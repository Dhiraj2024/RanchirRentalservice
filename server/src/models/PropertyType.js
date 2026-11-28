import mongoose from 'mongoose';

const propertyTypeSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: 60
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

propertyTypeSchema.index({ isActive: 1, sortOrder: 1, name: 1 });

export const PropertyType = mongoose.model('PropertyType', propertyTypeSchema);
