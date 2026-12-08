import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLE_HOME_ROUTES } from '../constants/roles';
import { useLanguage } from '../context/LanguageContext';

export function ProtectedRoute({ allowedRoles, children }) {
  const { isAuthenticated, loading, hasAnyRole, primaryRole } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F8FC] flex items-center justify-center text-sm text-[#667085]">
        {t('common.loading')}
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !hasAnyRole(allowedRoles)) {
    return <Navigate to={ROLE_HOME_ROUTES[primaryRole] || '/'} replace />;
  }

  return children;
}
