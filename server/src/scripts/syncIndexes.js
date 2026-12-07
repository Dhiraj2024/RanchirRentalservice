import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../config/db.js';
import '../models/index.js';

const syncAllIndexes = async () => {
  await connectDB();
  const models = Object.values(mongoose.connection.models);
  await Promise.all(models.map((m) => m.syncIndexes()));
  console.log(`Synced MongoDB indexes across ${models.length} models.`);
  await disconnectDB();
};

syncAllIndexes().catch((err) => {
  console.error('Failed to sync MongoDB indexes:', err);
  process.exit(1);
});
