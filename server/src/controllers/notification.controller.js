import { Notification } from '../models/index.js';
import { notFound } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getMyNotifications = asyncHandler(async (req, res) => {
  const filter = {
    recipientRole: 'user',
    recipientUser: req.user._id
  };
  if (req.query.unread === 'true') {
    filter.isRead = false;
  }

  const [items, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(50).lean(),
    Notification.countDocuments({
      recipientRole: 'user',
      recipientUser: req.user._id,
      isRead: false
    })
  ]);

  res.json({ success: true, data: items, meta: { unreadCount } });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const notif = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipientUser: req.user._id },
    { $set: { isRead: true, readAt: new Date() } },
    { new: true }
  );
  if (!notif) throw notFound('Notification not found');
  res.json({ success: true, data: notif });
});

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  await Notification.updateMany(
    { recipientRole: 'user', recipientUser: req.user._id, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );
  res.json({ success: true, message: 'All notifications marked as read' });
});

export const getAdminNotifications = asyncHandler(async (req, res) => {
  const filter = { recipientRole: 'admin' };
  if (req.query.pendingOnly === 'true') {
    filter.requiresAction = true;
    filter.handledAt = null;
  }

  const [items, pendingCount] = await Promise.all([
    Notification.find(filter).sort({ handledAt: 1, createdAt: -1 }).limit(80).lean(),
    Notification.countDocuments({
      recipientRole: 'admin',
      requiresAction: true,
      handledAt: null
    })
  ]);

  res.json({ success: true, data: items, meta: { pendingCount } });
});

export const markAdminNotificationHandled = asyncHandler(async (req, res) => {
  const notif = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipientRole: 'admin' },
    { $set: { isRead: true, readAt: new Date(), handledAt: new Date() } },
    { new: true }
  );
  if (!notif) throw notFound('Notification not found');
  res.json({ success: true, data: notif });
});
