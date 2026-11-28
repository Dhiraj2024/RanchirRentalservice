import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Home,
  RotateCcw,
  Users
} from 'lucide-react';
import { api } from '../../../services/api.js';
import { Loader } from '../../../components/common/Loader.jsx';

export default function AdminOverviewPage() {
  const { data: stats, isLoading } = useQuery({
    queryKey: ['admin', 'dashboard', 'stats'],
    queryFn: async () => (await api.get('/admin/dashboard/stats')).data.data
  });

  if (isLoading) return <Loader label="Loading dashboard metrics..." />;

  const cards = [
    { label: 'Total Customers', value: stats?.totalCustomers ?? 0, icon: Users, to: '/admin/customers' },
    { label: 'Total Properties', value: stats?.totalProperties ?? 0, icon: Building2, to: '/admin/properties' },
    { label: 'Available Properties', value: stats?.availableProperties ?? 0, icon: CheckCircle2, to: '/admin/properties' },
    { label: 'Booked Properties', value: stats?.bookedProperties ?? 0, icon: Home, to: '/admin/properties' },
    { label: 'Total Visits', value: stats?.totalVisits ?? 0, icon: CalendarClock, to: '/admin/visits' },
    { label: "Today's Visits", value: stats?.todaysVisits ?? 0, icon: CalendarClock, to: '/admin/visits' },
    { label: 'Total Room Bookings', value: stats?.totalRoomBookings ?? 0, icon: Home, to: '/admin/bookings' },
    { label: 'Pending Payments', value: stats?.pendingPayments ?? 0, icon: CreditCard, to: '/admin/payments', highlight: true },
    { label: 'Successful Payments', value: stats?.successfulPayments ?? 0, icon: CheckCircle2, to: '/admin/payments' },
    { label: 'Refund Requests', value: stats?.refundRequests ?? 0, icon: RotateCcw, to: '/admin/payments', highlight: stats?.refundRequests > 0 }
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Admin Dashboard Overview</h1>
        <p className="text-sm text-slate-500">
          Real-time operational overview of Ranchi Rental Service.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <Link
              key={c.label}
              to={c.to}
              className={`rounded-2xl border p-4 transition hover:shadow-sm ${
                c.highlight
                  ? 'bg-amber-50 border-amber-200'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between text-slate-500 mb-2">
                <span className="text-xs font-medium">{c.label}</span>
                <Icon className="w-4 h-4 text-brand-600" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900">{c.value}</div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
