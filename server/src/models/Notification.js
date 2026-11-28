import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    recipientRole: {
      type: String,
      enum: ['user', 'admin'],
      required: true
    },
    recipientUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    type: {
      type: String,
      required: true,
      trim: true
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    message: {
      type: String,
      required: true,
      trim: true
    },
    data: {
      refType: { type: String, trim: true, default: '' },
      refId: { type: String, trim: true, default: '' },
      url: { type: String, trim: true, default: '' }
    },
    isRead: {
      type: Boolean,
      default: false
    },
    readAt: {
      type: Date,
      default: null
    },
    requiresAction: {
      type: Boolean,
      default: false
    },
    handledAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

notificationSchema.index({ recipientUser: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipientRole: 1, requiresAction: 1, handledAt: 1, createdAt: -1 });

export const Notification = mongoose.model('Notification', notificationSchema);
