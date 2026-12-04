import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Navbar } from '../components/layout/Navbar.jsx';
import { Footer } from '../components/layout/Footer.jsx';
import { Loader } from '../components/common/Loader.jsx';
import { ProtectedRoute } from './ProtectedRoute.jsx';
import { AdminRoute } from './AdminRoute.jsx';

const HomePage = lazy(() => import('../pages/HomePage.jsx'));
const PropertiesPage = lazy(() => import('../features/properties/pages/PropertiesPage.jsx'));
const PropertyDetailsPage = lazy(() =>
  import('../features/properties/pages/PropertyDetailsPage.jsx')
);
const AuthPage = lazy(() => import('../features/auth/pages/AuthPage.jsx'));
const MyProfilePage = lazy(() => import('../features/dashboard/user/MyProfilePage.jsx'));
const MyVisitsPage = lazy(() => import('../features/dashboard/user/MyVisitsPage.jsx'));
const MyBookingsPage = lazy(() => import('../features/dashboard/user/MyBookingsPage.jsx'));
const MyReviewsPage = lazy(() => import('../features/reviews/pages/MyReviewsPage.jsx'));
const VisitCartPage = lazy(() => import('../features/visits/pages/VisitCartPage.jsx'));
const BookRoomPage = lazy(() => import('../features/bookings/pages/BookRoomPage.jsx'));

const AdminLayout = lazy(() => import('../features/dashboard/admin/AdminLayout.jsx'));
const AdminOverviewPage = lazy(() => import('../features/dashboard/admin/AdminOverviewPage.jsx'));
const AdminPropertiesPage = lazy(() =>
  import('../features/dashboard/admin/AdminPropertiesPage.jsx')
);
const AdminMasterDataPage = lazy(() =>
  import('../features/dashboard/admin/AdminMasterDataPage.jsx')
);
const AdminVisitsPage = lazy(() => import('../features/dashboard/admin/AdminVisitsPage.jsx'));
const AdminVisitPackagesPage = lazy(() =>
  import('../features/dashboard/admin/AdminVisitPackagesPage.jsx')
);
const AdminBookingsPage = lazy(() => import('../features/dashboard/admin/AdminBookingsPage.jsx'));
const AdminPaymentsPage = lazy(() => import('../features/dashboard/admin/AdminPaymentsPage.jsx'));
const AdminCustomersPage = lazy(() =>
  import('../features/dashboard/admin/AdminCustomersPage.jsx')
);
const AdminBrokerContactsPage = lazy(() =>
  import('../features/dashboard/admin/AdminBrokerContactsPage.jsx')
);
const AdminReviewsPage = lazy(() => import('../features/dashboard/admin/AdminReviewsPage.jsx'));
const AdminReportsPage = lazy(() => import('../features/reports/pages/AdminReportsPage.jsx'));
const AdminAuditLogsPage = lazy(() => import('../features/dashboard/admin/AdminAuditLogsPage.jsx'));
const AdminSettingsPage = lazy(() => import('../features/dashboard/admin/AdminSettingsPage.jsx'));

function NotFoundPage() {
  return (
    <div className="max-w-xl mx-auto px-4 py-16 text-center">
      <h1 className="text-2xl font-bold text-slate-900">404 — Page Not Found</h1>
      <p className="mt-2 text-sm text-slate-600">The page you requested does not exist.</p>
    </div>
  );
}

export function AppRoutes() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <div className="flex-1">
        <Suspense fallback={<Loader />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/properties" element={<PropertiesPage />} />
            <Route path="/properties/:id" element={<PropertyDetailsPage />} />
            <Route path="/visit-cart" element={<VisitCartPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <MyProfilePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/my-visits"
              element={
                <ProtectedRoute>
                  <MyVisitsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/my-bookings"
              element={
                <ProtectedRoute>
                  <MyBookingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/my-reviews"
              element={
                <ProtectedRoute>
                  <MyReviewsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/bookings/new/:propertyId"
              element={
                <ProtectedRoute>
                  <BookRoomPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <AdminRoute>
                  <AdminLayout />
                </AdminRoute>
              }
            >
              <Route index element={<AdminOverviewPage />} />
              <Route path="properties" element={<AdminPropertiesPage />} />
              <Route path="master-data" element={<AdminMasterDataPage />} />
              <Route path="visits" element={<AdminVisitsPage source="ONLINE" />} />
              <Route path="online-visits" element={<AdminVisitsPage source="ONLINE" />} />
              <Route path="offline-visits" element={<AdminVisitsPage source="OFFLINE" />} />
              <Route path="bookings" element={<AdminBookingsPage source="ONLINE" />} />
              <Route path="online-bookings" element={<AdminBookingsPage source="ONLINE" />} />
              <Route path="offline-bookings" element={<AdminBookingsPage source="OFFLINE" />} />
              <Route path="payments" element={<AdminPaymentsPage />} />
              <Route path="visit-packages" element={<AdminVisitPackagesPage />} />
              <Route path="customers" element={<AdminCustomersPage />} />
              <Route path="broker-contacts" element={<AdminBrokerContactsPage />} />
              <Route path="reviews" element={<AdminReviewsPage />} />
              <Route path="reports" element={<AdminReportsPage />} />
              <Route path="audit-logs" element={<AdminAuditLogsPage />} />
              <Route path="settings" element={<AdminSettingsPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </div>
      <Footer />
    </div>
  );
}
