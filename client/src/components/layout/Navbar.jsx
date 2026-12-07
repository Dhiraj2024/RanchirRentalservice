import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  Building2,
  CheckCheck,
  LogOut,
  Menu,
  ShieldCheck,
  ShoppingBag,
  UserCircle2,
  X
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotifications } from '../../context/NotificationContext.jsx';
import { useVisitCart } from '../../context/VisitCartContext.jsx';

export function Navbar() {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const { notifications, adminPending, unreadCount, markRead, markAllRead, handleAdminDismiss } =
    useNotifications();
  const { count: visitCartCount } = useVisitCart();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    navigate('/');
  };

  const navLinkClass = ({ isActive }) =>
    `text-sm font-medium transition-colors ${
      isActive ? 'text-brand-600' : 'text-slate-700 hover:text-brand-600'
    }`;

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 font-bold text-slate-900">
{/* ----------------LOGO -----------------------------------------------*/}
            <span className="w-9 h-9 rounded-lg bg-brand-600 text-white flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </span>
            <span className="text-base sm:text-lg tracking-tight">Ranchi Rental Service</span>
          </Link>

          <nav className="hidden md:flex items-center gap-6">
            <NavLink to="/" className={navLinkClass}>
              Home
            </NavLink>
            <NavLink to="/properties" className={navLinkClass}>
              Properties
            </NavLink>
            {isAuthenticated && (
              <>
                <NavLink to="/my-visits" className={navLinkClass}>
                  My Visits
                </NavLink>
                <NavLink to="/my-bookings" className={navLinkClass}>
                  My Bookings
                </NavLink>
                <NavLink to="/my-reviews" className={navLinkClass}>
                  My Reviews
                </NavLink>
              </>
            )}
            {isAdmin && (
              <NavLink
                to="/admin"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg hover:bg-amber-100"
              >
                <ShieldCheck className="w-4 h-4" />
                Admin
              </NavLink>
            )}
          </nav>

          <div className="hidden md:flex items-center gap-3 relative">
            <Link
              to="/visit-cart"
              className="relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
              aria-label="Visit Cart"
            >
              <ShoppingBag className="w-4 h-4 text-brand-600" />
              <span>Visit Cart</span>
              {visitCartCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-brand-600 text-white text-[10px] font-bold">
                  {visitCartCount}
                </span>
              )}
            </Link>

            {isAuthenticated && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setBellOpen((p) => !p)}
                  className="relative p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                  aria-label="Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {(isAdmin ? adminPending.length : unreadCount) > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold">
                      {isAdmin ? adminPending.length : unreadCount}
                    </span>
                  )}
                </button>

                {bellOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl border border-slate-200 shadow-lg p-3 z-50 space-y-2 max-h-96 overflow-y-auto">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <span className="font-semibold text-xs text-slate-900">Notifications</span>
                      {!isAdmin && unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllRead}
                          className="inline-flex items-center gap-1 text-[11px] text-brand-600 hover:underline"
                        >
                          <CheckCheck className="w-3 h-3" /> Mark all read
                        </button>
                      )}
                    </div>
                    {(isAdmin ? adminPending : notifications).slice(0, 10).map((n) => (
                      <div
                        key={n._id}
                        className={`p-2.5 rounded-xl text-xs border ${
                          n.isRead
                            ? 'bg-slate-50 border-slate-100 text-slate-600'
                            : 'bg-brand-50/50 border-brand-200 text-slate-900'
                        }`}
                      >
                        <div className="font-semibold">{n.title}</div>
                        <p className="mt-0.5 text-[11px]">{n.message}</p>
                        <div className="flex justify-between mt-1.5">
                          {n.data?.url && (
                            <Link
                              to={n.data.url}
                              onClick={() => setBellOpen(false)}
                              className="text-brand-600 font-semibold hover:underline"
                            >
                              Open
                            </Link>
                          )}
                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() => handleAdminDismiss(n._id)}
                              className="text-emerald-700 font-semibold"
                            >
                              Mark Handled
                            </button>
                          ) : (
                            !n.isRead && (
                              <button
                                type="button"
                                onClick={() => markRead(n._id)}
                                className="text-slate-500 hover:underline"
                              >
                                Mark Read
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                    {(isAdmin ? adminPending : notifications).length === 0 && (
                      <p className="text-xs text-slate-400 text-center py-4">No notifications</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {isAuthenticated ? (
              <>
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-brand-600 px-3 py-1.5 rounded-lg border border-slate-200"
                >
                  <UserCircle2 className="w-4 h-4" />
                  <span>{user.name.split(' ')[0]}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-red-600 px-2.5 py-1.5"
                >
                  <LogOut className="w-4 h-4" />
                  Logout
                </button>
              </>
            ) : (
              <Link
                to="/auth"
                className="inline-flex items-center justify-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 transition-colors"
              >
                Login / Register
              </Link>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3">
            <Link to="/" onClick={() => setMobileOpen(false)} className="block text-sm font-medium text-slate-700">
              Home
            </Link>
            <Link to="/properties" onClick={() => setMobileOpen(false)} className="block text-sm font-medium text-slate-700">
              Properties
            </Link>
            <Link to="/visit-cart" onClick={() => setMobileOpen(false)} className="flex items-center justify-between text-sm font-medium text-brand-700">
              <span>Visit Cart</span>
              {visitCartCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-brand-600 text-white text-xs font-bold">
                  {visitCartCount}
                </span>
              )}
            </Link>
            {isAuthenticated && (
              <>
                <Link to="/my-visits" onClick={() => setMobileOpen(false)} className="block text-sm font-medium text-slate-700">
                  My Visits
                </Link>
                <Link to="/my-bookings" onClick={() => setMobileOpen(false)} className="block text-sm font-medium text-slate-700">
                  My Bookings
                </Link>
                <Link to="/my-reviews" onClick={() => setMobileOpen(false)} className="block text-sm font-medium text-slate-700">
                  My Reviews
                </Link>
                <Link to="/profile" onClick={() => setMobileOpen(false)} className="block text-sm font-medium text-slate-700">
                  My Profile ({user.name})
                </Link>
              </>
            )}
            {isAdmin && (
              <Link to="/admin" onClick={() => setMobileOpen(false)} className="block text-sm font-semibold text-amber-700">
                Admin Dashboard
              </Link>
            )}
            {isAuthenticated ? (
              <button
                type="button"
                onClick={handleLogout}
                className="w-full text-left text-sm font-medium text-red-600 pt-2 border-t border-slate-100"
              >
                Logout
              </button>
            ) : (
              <Link
                to="/auth"
                onClick={() => setMobileOpen(false)}
                className="block w-full text-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white"
              >
                Login / Register
              </Link>
            )}
          </div>
        )}
      </header>

      {/* Persistent Pending Admin Popup Stack until Admin acts */}
      {isAdmin && adminPending.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 w-80 max-w-[calc(100vw-2rem)] space-y-2">
          {adminPending.slice(0, 3).map((n) => (
            <div
              key={n._id}
              className="bg-slate-900 text-white rounded-2xl shadow-xl border border-amber-400/40 p-3.5 text-xs space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-amber-300">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{n.title}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleAdminDismiss(n._id)}
                  className="text-slate-400 hover:text-white"
                  title="Mark Handled"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-slate-200 leading-snug">{n.message}</p>
              <div className="flex justify-between items-center pt-1">
                {n.data?.url && (
                  <Link
                    to={n.data.url}
                    className="px-2.5 py-1 rounded-lg bg-brand-600 text-white font-semibold"
                  >
                    Take Action
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => handleAdminDismiss(n._id)}
                  className="text-emerald-300 hover:underline font-medium"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
