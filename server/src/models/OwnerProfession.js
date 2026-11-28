import mongoose from 'mongoose';

const ownerProfessionSchema = new mongoose.Schema(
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

ownerProfessionSchema.index({ isActive: 1, sortOrder: 1, name: 1 });

export const OwnerProfession = mongoose.model('OwnerProfession', ownerProfessionSchema);
