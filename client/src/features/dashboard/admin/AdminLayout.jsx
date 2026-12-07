import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Building,
  CalendarClock,
  CreditCard,
  Database,
  FileSpreadsheet,
  History,
  Home,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Package,
  PhoneCall,
  Settings,
  Users,
  X
} from 'lucide-react';

const ADMIN_LINKS = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/properties', label: 'Manage Properties', icon: Building },
  { to: '/admin/master-data', label: 'Master Data & Links', icon: Database },
  { to: '/admin/visits', label: 'Property Visits', icon: CalendarClock },
  { to: '/admin/offline-visits', label: 'Offline Visits', icon: CalendarClock },
  { to: '/admin/online-bookings', label: 'Online Bookings', icon: Home },
  { to: '/admin/offline-bookings', label: 'Offline Bookings', icon: Home },
  { to: '/admin/payments', label: 'Payment Verification', icon: CreditCard },
  { to: '/admin/visit-packages', label: 'Visit Pricing', icon: Package },
  { to: '/admin/customers', label: 'Customers', icon: Users },
  { to: '/admin/broker-contacts', label: 'Owner Contacts', icon: PhoneCall },
  { to: '/admin/reviews', label: 'Manage Reviews', icon: MessageSquare },
  { to: '/admin/reports', label: 'Backup & Reports', icon: FileSpreadsheet },
  { to: '/admin/audit-logs', label: 'Audit Logs', icon: History },
  { to: '/admin/settings', label: 'Settings', icon: Settings }
];

export default function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const linkClass = ({ isActive }) =>
    `flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition ${
      isActive
        ? 'bg-brand-600 text-white'
        : 'text-slate-700 hover:bg-slate-100'
    }`;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="md:hidden mb-4 flex items-center justify-between bg-white border border-slate-200 rounded-xl px-4 py-2.5">
        <span className="font-semibold text-sm text-slate-900">Admin Navigation</span>
        <button
          type="button"
          onClick={() => setSidebarOpen((p) => !p)}
          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
        >
          {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      <div className="flex flex-col md:flex-row gap-6">
        <aside
          className={`${
            sidebarOpen ? 'block' : 'hidden'
          } md:block w-full md:w-64 shrink-0 bg-white border border-slate-200 rounded-2xl p-3 h-fit space-y-1`}
        >
          {ADMIN_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={linkClass}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </aside>

        <section className="flex-1 min-w-0">
          <Outlet />
        </section>
      </div>
    </div>
  );
}
