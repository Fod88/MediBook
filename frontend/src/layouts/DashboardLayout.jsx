import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  Calendar,
  CalendarClock,
  CalendarOff,
  CreditCard,
  FileCheck2,
  FolderKanban,
  Globe,
  ListChecks,
  LogOut,
  Menu,
  MessageSquare,
  ShieldCheck,
  Star,
  Stethoscope,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ROLE_HOME_ROUTES, USER_ROLES } from '../constants/roles';
import { Avatar } from '../components/ui/Avatar';
import { getEntityId, getLocalizedField } from '../utils/formatters';
import { notificationService } from '../services/notificationService';

function getNavItems(activeSection, t, userRoles) {
  if (activeSection === USER_ROLES.PATIENT) {
    const items = [
      { to: '/patient/dashboard', label: t('nav.dashboard'), icon: Activity },
      { to: '/doctors', label: t('nav.doctors'), icon: Stethoscope },
      { to: '/patient/appointments', label: t('nav.appointments'), icon: Calendar },
      { to: '/patient/waitlist', label: t('nav.waitlist'), icon: ListChecks },
      { to: '/patient/messages', label: t('nav.messages'), icon: MessageSquare },
      { to: '/patient/notifications', label: t('nav.notifications'), icon: Bell },
      { to: '/patient/profile', label: t('nav.profile'), icon: User },
    ];
    if (!userRoles.includes(USER_ROLES.DOCTOR)) {
      items.push({ to: '/doctor/application', label: t('nav.application'), icon: FileCheck2 });
    }
    return items;
  }

  if (activeSection === USER_ROLES.DOCTOR) {
    return [
      { to: '/doctor/dashboard', label: t('nav.dashboard'), icon: Activity },
      { to: '/doctor/appointments', label: t('nav.appointments'), icon: Calendar },
      { to: '/doctor/availability', label: t('nav.availability'), icon: CalendarClock },
      { to: '/doctor/time-off', label: t('nav.timeOff'), icon: CalendarOff },
      { to: '/doctor/application', label: t('nav.application'), icon: FileCheck2 },
      { to: '/doctor/messages', label: t('nav.messages'), icon: MessageSquare },
      { to: '/doctor/notifications', label: t('nav.notifications'), icon: Bell },
      { to: '/doctor/reviews', label: t('nav.reviews'), icon: Star },
    ];
  }

  if (activeSection === USER_ROLES.ADMIN) {
    return [
      { to: '/admin/dashboard', label: t('nav.dashboard'), icon: Activity },
      { to: '/admin/applications', label: t('nav.doctorApplications'), icon: FileCheck2 },
      { to: '/admin/specialties', label: t('nav.specialties'), icon: FolderKanban },
      { to: '/admin/appointments', label: t('nav.appointments'), icon: Calendar, comingSoon: true },
      { to: '/admin/payments', label: t('nav.payments'), icon: CreditCard },
      { to: '/admin/reviews', label: t('nav.reviews'), icon: Star },
      { to: '/admin/users', label: t('nav.users'), icon: Users, comingSoon: true },
      { to: '/admin/audit-logs', label: t('nav.auditLogs'), icon: ShieldCheck, comingSoon: true },
      { to: '/admin/notifications', label: t('nav.notifications'), icon: Bell },
    ];
  }

  return [];
}

export function DashboardLayout() {
  const { user, userRoles, primaryRole, logout } = useAuth();
  const { lang, t, toggleLanguage } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  // Determine active portal from URL path for multi-role users (e.g. patient + doctor)
  let activeSection = primaryRole;
  if (location.pathname.startsWith('/admin') && userRoles.includes(USER_ROLES.ADMIN)) {
    activeSection = USER_ROLES.ADMIN;
  } else if (location.pathname.startsWith('/doctor/application') && !userRoles.includes(USER_ROLES.DOCTOR)) {
    activeSection = USER_ROLES.PATIENT;
  } else if (location.pathname.startsWith('/doctor') && userRoles.includes(USER_ROLES.DOCTOR)) {
    activeSection = USER_ROLES.DOCTOR;
  } else if (
    (location.pathname.startsWith('/patient') || location.pathname.startsWith('/payment')) &&
    userRoles.includes(USER_ROLES.PATIENT)
  ) {
    activeSection = USER_ROLES.PATIENT;
  }

  const navItems = getNavItems(activeSection, t, userRoles);
  const displayName = getLocalizedField(user, 'name', lang) || user?.name || '';
  const notificationsPath =
    activeSection === USER_ROLES.ADMIN
      ? '/admin/notifications'
      : activeSection === USER_ROLES.DOCTOR
        ? '/doctor/notifications'
        : '/patient/notifications';

  const userId = getEntityId(user);
  useEffect(() => {
    let active = true;
    if (!userId) return () => {};
    notificationService
      .getUnreadCount()
      .then((res) => {
        if (active) setUnreadCount(Number(res?.count || 0));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userId, location.pathname]);

  const handleSignOut = () => {
    logout();
    navigate('/login');
  };

  const renderRoleSwitcher = () => {
    if (userRoles.length <= 1) return null;
    return (
      <div className="px-3 pt-3">
        <div className="flex items-center gap-1 p-1 bg-[#F5F8FC] border border-[#E4EAF1] rounded-lg">
          {userRoles.map((role) => (
            <Link
              key={role}
              to={ROLE_HOME_ROUTES[role] || '/'}
              onClick={() => setSidebarOpen(false)}
              className={`flex-1 text-center py-1.5 px-2 text-xs font-medium rounded-md transition-colors ${
                activeSection === role
                  ? 'bg-white text-[#1769AA] shadow-xs'
                  : 'text-[#667085] hover:text-[#1D2939]'
              }`}
            >
              {t(`roles.${role}`)}
            </Link>
          ))}
        </div>
      </div>
    );
  };

  const renderNavLinks = () => (
    <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-[#EAF3FB] text-[#1769AA]'
                  : 'text-[#667085] hover:bg-[#F5F8FC] hover:text-[#1D2939]'
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate flex-1">{item.label}</span>
            {item.comingSoon && (
              <span className="text-[11px] font-medium text-[#667085] shrink-0">
                {t('common.comingSoonBadge')}
              </span>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#F5F8FC] text-[#1D2939] flex">
      <aside className="hidden lg:flex lg:flex-col w-64 bg-white border-e border-[#E4EAF1] shrink-0 sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-[#E4EAF1] flex items-center justify-between">
          <Link to="/" className="text-xl font-bold text-[#172B4D] font-display">
            {t('brand')}
          </Link>
          <span className="text-xs font-medium text-[#1769AA]">{t(`roles.${activeSection}`)}</span>
        </div>

        {renderRoleSwitcher()}
        {renderNavLinks()}

        <div className="p-4 border-t border-[#E4EAF1] space-y-3">
          <div className="flex items-center gap-3">
            <Avatar name={displayName} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#172B4D] truncate">{displayName}</p>
              <p className="text-xs text-[#667085] truncate">{user?.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#667085] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('nav.signOut')}</span>
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#172B4D]/40"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col border-e border-[#E4EAF1] z-10">
            <div className="h-16 px-5 border-b border-[#E4EAF1] flex items-center justify-between">
              <Link to="/" className="text-lg font-bold text-[#172B4D] font-display">
                {t('brand')}
              </Link>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 rounded-lg text-[#667085] hover:bg-[#F5F8FC]"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderRoleSwitcher()}
            {renderNavLinks()}
            <div className="p-4 border-t border-[#E4EAF1]">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-[#B91C1C] hover:bg-[#FEF2F2] rounded-lg"
              >
                <LogOut className="w-4 h-4" />
                <span>{t('nav.signOut')}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-[#E4EAF1] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#172B4D] hover:bg-[#F5F8FC]"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-medium text-[#667085] truncate">
              {t(`roles.${activeSection}`)} · {displayName}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleLanguage}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#1D2939] border border-[#E4EAF1] hover:bg-[#F5F8FC] cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#1769AA]" aria-hidden="true" />
              <span>{t('languageToggle')}</span>
            </button>

            <Link
              to={notificationsPath}
              className="relative p-2 rounded-lg border border-[#E4EAF1] text-[#667085] hover:text-[#1769AA] hover:bg-[#F5F8FC]"
              aria-label={t('nav.notifications')}
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -end-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#1769AA] text-white text-[10px] font-bold font-mono-tabular flex items-center justify-center">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
