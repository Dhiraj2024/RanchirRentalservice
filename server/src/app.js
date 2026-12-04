import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import apiRoutes from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export const createApp = () => {
  const app = express();

  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || env.clientUrls.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('CORS policy: origin not allowed'));
      },
      credentials: true
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  app.use('/api', apiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};




// import express from 'express';
// import cors from 'cors';
// import helmet from 'helmet';
// import cookieParser from 'cookie-parser';
// import { env } from './config/env.js';
// import apiRoutes from './routes/index.js';
// import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

// export const createApp = () => {
//   const app = express();

//   app.set('trust proxy', 1);

//   app.use(helmet());
//   app.use(
//     cors({
//       origin: (origin, callback) => {
//         if (
//           !origin ||
//           env.clientUrls.includes(origin) ||
//           origin.endsWith('.devtunnels.ms')
//         ) {
//           return callback(null, true);
//         }
//         return callback(new Error('CORS policy: origin not allowed'));
//       },
//       credentials: true,
//       methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
//       allowedHeaders: ['Content-Type', 'Authorization'],
//     })
//   );

//   app.use(express.json({ limit: '1mb' }));
//   app.use(express.urlencoded({ extended: true, limit: '1mb' }));
//   app.use(cookieParser());

//   app.use('/api', apiRoutes);

//   app.use(notFoundHandler);
//   app.use(errorHandler);

//   return app;
// };