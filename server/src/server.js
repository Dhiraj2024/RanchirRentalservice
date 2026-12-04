import http from 'http';
import { createApp } from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { env, validateRequiredEnv } from './config/env.js';
import { startVisitHoldExpiryJob } from './jobs/expireVisitHolds.job.js';
import { startPendingBookingExpiryJob } from './jobs/expirePendingBookings.job.js';
import { initSocketServer } from './sockets/index.js';
// import cors from 'cors';
// app.use(
//   cors({
//     origin: [
//       'http://localhost:5173',
//       'https://goldmine-retiree-skater.ngrok-free.dev',
//     ],
//     credentials: true,
//   })
// );

const startServer = async () => {
  validateRequiredEnv();
  await connectDB();

  const holdExpiryTask = startVisitHoldExpiryJob();
  const pendingBookingExpiryTask = startPendingBookingExpiryJob();

  const app = createApp();
  const server = http.createServer(app);
  initSocketServer(server);

  server.listen(env.port, () => {
    console.log(`${env.appName} API running on port ${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async (signal) => {
    console.log(`${signal} received, shutting down gracefully...`);
    holdExpiryTask.stop();
    pendingBookingExpiryTask.stop();
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
