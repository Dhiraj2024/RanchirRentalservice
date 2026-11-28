import mongoose from 'mongoose';

const visitPackageSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80
    },
    visitCount: {
      type: Number,
      required: true,
      min: 1,
      unique: true
    },
    price: {
      type: Number,
      required: true,
      min: 0
    },
    onlineDiscountType: {
      type: String,
      enum: ['PERCENT', 'FLAT'],
      default: 'FLAT'
    },
    onlineDiscountValue: {
      type: Number,
      default: 0,
      min: 0
    },
    description: {
      type: String,
      trim: true,
      default: ''
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  { timestamps: true }
);

visitPackageSchema.index({ isActive: 1, visitCount: 1 });

export const VisitPackage = mongoose.model('VisitPackage', visitPackageSchema);
