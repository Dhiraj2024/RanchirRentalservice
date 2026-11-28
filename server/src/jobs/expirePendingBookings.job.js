import cron from 'node-cron';
import { RoomBooking } from '../models/index.js';

export const expireExpiredPendingBookings = async (now = new Date()) => {
  const result = await RoomBooking.updateMany(
    {
      status: 'PENDING',
      roomPayment: null,
      expiresAt: { $ne: null, $lt: now }
    },
    {
      $set: { status: 'EXPIRED' }
    }
  );
  return result.modifiedCount || 0;
};

export const startPendingBookingExpiryJob = () => {
  return cron.schedule('*/5 * * * *', async () => {
    try {
      await expireExpiredPendingBookings();
    } catch (err) {
      console.error('[expirePendingBookingsJob] error:', err.message);
    }
  });
};
