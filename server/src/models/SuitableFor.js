import mongoose from 'mongoose';

const suitableForSchema = new mongoose.Schema(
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

suitableForSchema.index({ isActive: 1, sortOrder: 1, name: 1 });

export const SuitableFor = mongoose.model('SuitableFor', suitableForSchema);
