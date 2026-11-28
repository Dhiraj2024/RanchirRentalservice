import cron from 'node-cron';
import { Visit } from '../models/index.js';

export const expireExpiredVisitHolds = async (now = new Date()) => {
  const result = await Visit.updateMany(
    {
      status: 'HELD',
      heldUntil: { $lt: now }
    },
    {
      $set: { status: 'EXPIRED' }
    }
  );
  return result.modifiedCount || 0;
};

export const startVisitHoldExpiryJob = () => {
  // Run every minute to release unpaid 15-minute visit holds without deleting history
  return cron.schedule('* * * * *', async () => {
    try {
      await expireExpiredVisitHolds();
    } catch (err) {
      console.error('[expireVisitHoldsJob] error:', err.message);
    }
  });
};
