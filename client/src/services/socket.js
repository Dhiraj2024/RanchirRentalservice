import { io } from 'socket.io-client';

export const createSocketConnection = (token) => {
  const url = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';
  return io(url, {
    ...(token ? { auth: { token } } : {}),
    withCredentials: true,
    transports: ['websocket', 'polling'],
    reconnectionAttempts: 5,
    reconnectionDelay: 2500
  });
};
