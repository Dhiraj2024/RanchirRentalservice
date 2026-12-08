import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from './AuthContext.jsx';
import { api } from '../services/api.js';
import { createSocketConnection } from '../services/socket.js';

const NotificationContext = createContext(null);

const ADMIN_EVENTS = [
  'user:registered',
  'visit:requested',
  'booking:requested',
  'utr:submitted',
  'cancellation:requested',
  'refund:requested',
  'review:submitted',
  'notification:new'
];

const USER_EVENTS = [
  'visit:approved',
  'visit:rejected',
  'payment:approved',
  'payment:rejected',
  'booking:confirmed',
  'booking:rejected',
  'refund:required',
  'refund:processed',
  'cancellation:updated',
  'notification:new'
];

export function NotificationProvider({ children }) {
  const { isAuthenticated, isAdmin } = useAuth();
  const qc = useQueryClient();
  const [notifications, setNotifications] = useState([]);
  const [adminPending, setAdminPending] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    if (!isAuthenticated) {
      setNotifications([]);
      setAdminPending([]);
      setUnreadCount(0);
      return;
    }

    try {
      const res = await api.get('/notifications');
      setNotifications(res.data.data || []);
      setUnreadCount(res.data.meta?.unreadCount || 0);

      if (isAdmin) {
        const adminRes = await api.get('/admin/notifications', {
          params: { pendingOnly: 'true' }
        });
        setAdminPending(adminRes.data.data || []);
      }
    } catch {
      // ignore transient load failure
    }
  }, [isAuthenticated, isAdmin]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;

    const socket = createSocketConnection();

    const handleIncoming = (notif) => {
      if (isAdmin && notif?.recipientRole === 'admin') {
        if (notif.requiresAction) {
          setAdminPending((prev) =>
            prev.some((x) => x._id === notif._id) ? prev : [notif, ...prev]
          );
        }
        qc.invalidateQueries({ queryKey: ['admin'] });
      } else {
        setNotifications((prev) =>
          prev.some((x) => x._id === notif._id) ? prev : [notif, ...prev]
        );
        setUnreadCount((c) => c + 1);
        qc.invalidateQueries({ queryKey: ['visits', 'my'] });
        qc.invalidateQueries({ queryKey: ['bookings', 'my'] });
      }
    };

    const events = isAdmin ? ADMIN_EVENTS : USER_EVENTS;
    events.forEach((ev) => socket.on(ev, handleIncoming));

    return () => {
      events.forEach((ev) => socket.off(ev, handleIncoming));
      socket.disconnect();
    };
  }, [isAuthenticated, isAdmin, qc]);

  const markRead = useCallback(async (id) => {
    await api.patch(`/notifications/${id}/read`);
    setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
    setUnreadCount((c) => Math.max(0, c - 1));
  }, []);

  const markAllRead = useCallback(async () => {
    await api.patch('/notifications/read-all');
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  }, []);

  const handleAdminDismiss = useCallback(async (id) => {
    await api.patch(`/admin/notifications/${id}/handled`);
    setAdminPending((prev) => prev.filter((n) => n._id !== id));
  }, []);

  const value = useMemo(
    () => ({
      notifications,
      adminPending,
      unreadCount,
      loadNotifications,
      markRead,
      markAllRead,
      handleAdminDismiss
    }),
    [
      notifications,
      adminPending,
      unreadCount,
      loadNotifications,
      markRead,
      markAllRead,
      handleAdminDismiss
    ]
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used inside NotificationProvider');
  return ctx;
}
