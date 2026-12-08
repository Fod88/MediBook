import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { USER_ROLES } from '../constants/roles';
import { PublicLayout } from '../layouts/PublicLayout';
import { AuthLayout } from '../layouts/AuthLayout';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { ProtectedRoute } from './ProtectedRoute';

// Public Pages
import { LandingPage } from '../pages/public/LandingPage';
import { SpecialtiesPage } from '../pages/public/SpecialtiesPage';
import { DoctorsPage } from '../pages/public/DoctorsPage';
import { DoctorProfilePage } from '../pages/public/DoctorProfilePage';

// Auth Pages
import { LoginPage } from '../pages/auth/LoginPage';
import { RegisterPage } from '../pages/auth/RegisterPage';
import { VerifyEmailPage } from '../pages/auth/VerifyEmailPage';
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '../pages/auth/ResetPasswordPage';

// Patient Pages
import { PatientDashboardPage } from '../pages/patient/PatientDashboardPage';
import { PatientAppointmentsPage } from '../pages/patient/PatientAppointmentsPage';
import { PatientWaitlistPage } from '../pages/patient/PatientWaitlistPage';
import { PatientReviewsPage } from '../pages/patient/PatientReviewsPage';
import { BookingCheckoutPage } from '../pages/patient/BookingCheckoutPage';
import { PaymentResultPage } from '../pages/patient/PaymentResultPage';

// Doctor Pages
import { DoctorDashboardPage } from '../pages/doctor/DoctorDashboardPage';
import { DoctorAppointmentsPage } from '../pages/doctor/DoctorAppointmentsPage';
import { DoctorAvailabilityPage } from '../pages/doctor/DoctorAvailabilityPage';
import { DoctorTimeOffPage } from '../pages/doctor/DoctorTimeOffPage';
import { DoctorApplicationPage } from '../pages/doctor/DoctorApplicationPage';
import { DoctorReviewsPage } from '../pages/doctor/DoctorReviewsPage';

// Shared Pages
import { AppointmentDetailsPage } from '../pages/shared/AppointmentDetailsPage';
import { MessagesPage } from '../pages/shared/MessagesPage';
import { NotificationsPage } from '../pages/shared/NotificationsPage';
import { ProfilePage } from '../pages/shared/ProfilePage';

// Admin Pages
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage';
import { AdminDoctorApplicationsPage } from '../pages/admin/AdminDoctorApplicationsPage';
import { AdminSpecialtiesPage } from '../pages/admin/AdminSpecialtiesPage';
import { AdminPaymentsPage } from '../pages/admin/AdminPaymentsPage';
import { AdminAppointmentsPage } from '../pages/admin/AdminAppointmentsPage';
import { AdminReviewsPage } from '../pages/admin/AdminReviewsPage';
import { AdminUsersPage } from '../pages/admin/AdminUsersPage';
import { AdminAuditLogsPage } from '../pages/admin/AdminAuditLogsPage';

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public Routes */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/specialties" element={<SpecialtiesPage />} />
          <Route path="/doctors" element={<DoctorsPage />} />
          <Route path="/doctors/:id" element={<DoctorProfilePage />} />
        </Route>

        {/* Auth Routes */}
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Route>

        {/* Patient Protected Portal */}
        <Route
          path="/patient"
          element={
            <ProtectedRoute allowedRoles={[USER_ROLES.PATIENT]}>
              <DashboardLayout />
            </ProtectedRoute>
          }
        >
          <Route path="dashboard" element={<PatientDashboardPage />} />
          <Route path="appointments" element={<PatientAppointmentsPage />} />
          <Route path="waitlist" element={<PatientWaitlistPage />} />
          <Route path="reviews" element={<PatientReviewsPage />} />
          <Route path="messages" element={<MessagesPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="checkout/:appointmentId" element={<BookingCheckoutPage />} />
        </Route>

        {/* Payment Gateway Return Routes (/payment/return is backend default, /payment/result alias) */}
        <Route
          path="/payment/result"
          element={
            <ProtectedRoute allowedRoles={[USER_ROLES.PATIENT]}>
              <DashboardLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<PaymentResultPage />} />
        </Route>
        <Route
          path="/payment/return"
          element={
            <ProtectedRoute allowedRoles={[USER_ROLES.PATIENT]}>
              <DashboardLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<PaymentResultPage />} />
        </Route>

        {/* Shared Appointment Details */}
        <Route
          path="/appointments/:id"
          element={
            <ProtectedRoute allowedRoles={[USER_ROLES.PATIENT, USER_ROLES.DOCTOR, USER_ROLES.ADMIN]}>
              <DashboardLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<AppointmentDetailsPage />} />
        </Route>

        {/* Doctor Application Portal (verified Patient applying to become Doctor, or existing Doctor) */}
        <Route
          path="/doctor/application"
          element={
            <ProtectedRoute allowedRoles={[USER_ROLES.PATIENT, USER_ROLES.DOCTOR]}>
              <DashboardLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DoctorApplicationPage />} />
        </Route>

        {/* Doctor Protected Portal */}
        <Route
          path="/doctor"
          element={
            <ProtectedRoute allowedRoles={[USER_ROLES.DOCTOR]}>
              <DashboardLayout />
            </ProtectedRoute>
          }
        >
          <Route path="dashboard" element={<DoctorDashboardPage />} />
          <Route path="appointments" element={<DoctorAppointmentsPage />} />
          <Route path="availability" element={<DoctorAvailabilityPage />} />
          <Route path="time-off" element={<DoctorTimeOffPage />} />
          <Route path="messages" element={<MessagesPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="reviews" element={<DoctorReviewsPage />} />
        </Route>

        {/* Admin Protected Portal */}
        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={[USER_ROLES.ADMIN]}>
              <DashboardLayout />
            </ProtectedRoute>
          }
        >
          <Route path="dashboard" element={<AdminDashboardPage />} />
          <Route path="applications" element={<AdminDoctorApplicationsPage />} />
          <Route path="specialties" element={<AdminSpecialtiesPage />} />
          <Route path="appointments" element={<AdminAppointmentsPage />} />
          <Route path="payments" element={<AdminPaymentsPage />} />
          <Route path="reviews" element={<AdminReviewsPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="audit-logs" element={<AdminAuditLogsPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
        </Route>

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
