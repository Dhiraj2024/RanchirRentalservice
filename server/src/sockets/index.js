import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';

let ioInstance = null;

export const getIO = () => ioInstance;

const extractCookieToken = (cookieHeader = '') => {
  for (const part of String(cookieHeader).split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'token') return decodeURIComponent(rest.join('='));
  }
  return null;
};

export const initSocketServer = (httpServer) => {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin || env.clientUrls.includes(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Not allowed by Socket CORS'));
        }
      },
      credentials: true
    }
  });

  ioInstance.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        extractCookieToken(socket.handshake.headers?.cookie) ||
        (socket.handshake.headers?.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.slice(7).trim()
          : null);

      if (!token) {
        return next(new Error('Authentication required'));
      }

      const payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
      const user = await User.findById(payload.sub)
        .select('role status name tokenVersion')
        .lean();
      if (!user || user.status !== 'active') {
        return next(new Error('Account inactive or blocked'));
      }
      if ((payload.ver ?? 0) !== (user.tokenVersion ?? 0)) {
        return next(new Error('Session revoked'));
      }

      socket.user = {
        id: user._id.toString(),
        role: user.role,
        name: user.name
      };
      return next();
    } catch {
      return next(new Error('Invalid session token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    socket.join(`user:${socket.user.id}`);
    if (socket.user.role === 'admin') {
      socket.join('admins');
    }

    socket.emit('socket:ready', {
      userId: socket.user.id,
      role: socket.user.role
    });
  });

  return ioInstance;
};

export const emitToAdmins = (event, payload) => {
  if (ioInstance) {
    ioInstance.to('admins').emit(event, payload);
  }
};

export const emitToUser = (userId, event, payload) => {
  if (ioInstance && userId) {
    ioInstance.to(`user:${String(userId)}`).emit(event, payload);
  }
};
