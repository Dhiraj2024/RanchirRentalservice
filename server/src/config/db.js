import mongoose from 'mongoose';
import { env } from './env.js';

export const connectDB = async (uriOverride, dbNameOverride) => {
  const uri = uriOverride || env.mongoUri;
  const dbName = dbNameOverride || env.dbName;

  mongoose.set('strictQuery', true);

  const conn = await mongoose.connect(uri, {
    dbName,
    autoIndex: !env.isProd
  });

  if (!env.isTest) {
    console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
  }
  return conn;
};

export const disconnectDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};
