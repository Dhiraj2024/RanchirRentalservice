import { Notification } from '../models/Notification.js';
import { emitToAdmins, emitToUser } from '../sockets/index.js';

export const createAndEmitAdminNotification = async ({
  type,
  socketEvent,
  title,
  message,
  data = {},
  requiresAction = true
}) => {
  const notification = await Notification.create({
    recipientRole: 'admin',
    type,
    title,
    message,
    data,
    requiresAction
  });

  emitToAdmins(socketEvent || 'notification:new', notification.toObject());
  return notification;
};

export const createAndEmitUserNotification = async ({
  userId,
  type,
  socketEvent,
  title,
  message,
  data = {}
}) => {
  const notification = await Notification.create({
    recipientRole: 'user',
    recipientUser: userId,
    type,
    title,
    message,
    data
  });

  emitToUser(userId, socketEvent || 'notification:new', notification.toObject());
  return notification;
};
