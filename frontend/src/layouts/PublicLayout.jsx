import { useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { ROLE_HOME_ROUTES } from '../constants/roles';
import { Button } from '../components/ui/Button';

export function PublicLayout() {
  const { t, toggleLanguage } = useLanguage();
  const { isAuthenticated, primaryRole } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const dashboardRoute = isAuthenticated
    ? ROLE_HOME_ROUTES[primaryRole] || '/patient/dashboard'
    : '/login';
  const doctorCtaRoute = '/doctor/application';

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F8FC] text-[#1D2939]">
      <header className="bg-white border-b border-[#E4EAF1] sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="text-xl font-bold tracking-tight text-[#172B4D] font-display whitespace-nowrap shrink-0"
          >
            {t('brand')}
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#667085]">
            <Link
              to="/specialties"
              className="hover:text-[#1769AA] transition-colors whitespace-nowrap shrink-0"
            >
              {t('nav.specialties')}
            </Link>
            <Link
              to="/doctors"
              className="hover:text-[#1769AA] transition-colors whitespace-nowrap shrink-0"
            >
              {t('nav.doctors')}
            </Link>
            <Link
              to={doctorCtaRoute}
              className="hover:text-[#1769AA] transition-colors whitespace-nowrap shrink-0"
            >
              {t('nav.joinAsDoctor')}
            </Link>
            <Link
              to={isAuthenticated ? dashboardRoute : '/login'}
              className="hover:text-[#1769AA] transition-colors whitespace-nowrap shrink-0"
            >
              {isAuthenticated ? t('nav.dashboard') : t('nav.signIn')}
            </Link>
            <button
              type="button"
              onClick={toggleLanguage}
              className="hover:text-[#1769AA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('languageToggle')}
            </button>
          </nav>

          <div className="hidden md:flex items-center gap-2.5 shrink-0">
            {!isAuthenticated && (
              <Link to="/register">
                <Button variant="outline" size="sm" className="whitespace-nowrap">
                  {t('nav.register')}
                </Button>
              </Link>
            )}
            <Link to="/doctors">
              <Button variant="primary" size="sm" className="whitespace-nowrap">
                {t('nav.bookAppointment')}
              </Button>
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden p-2 rounded-lg text-[#172B4D] hover:bg-[#F5F8FC]"
            aria-label="Menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="md:hidden bg-white border-t border-[#E4EAF1] px-4 py-4 space-y-3">
            <Link
              to="/specialties"
              onClick={() => setMobileOpen(false)}
              className="block py-2 text-sm font-medium text-[#1D2939]"
            >
              {t('nav.specialties')}
            </Link>
            <Link
              to="/doctors"
              onClick={() => setMobileOpen(false)}
              className="block py-2 text-sm font-medium text-[#1D2939]"
            >
              {t('nav.doctors')}
            </Link>
            <Link
              to={doctorCtaRoute}
              onClick={() => setMobileOpen(false)}
              className="block py-2 text-sm font-medium text-[#1D2939]"
            >
              {t('nav.joinAsDoctor')}
            </Link>
            <Link
              to={isAuthenticated ? dashboardRoute : '/login'}
              onClick={() => setMobileOpen(false)}
              className="block py-2 text-sm font-medium text-[#1769AA]"
            >
              {isAuthenticated ? t('nav.dashboard') : t('nav.signIn')}
            </Link>
            {!isAuthenticated && (
              <Link
                to="/register"
                onClick={() => setMobileOpen(false)}
                className="block py-2 text-sm font-medium text-[#1769AA]"
              >
                {t('nav.register')}
              </Link>
            )}
            <div className="pt-2 border-t border-[#E4EAF1] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  toggleLanguage();
                  setMobileOpen(false);
                }}
                className="text-sm font-medium text-[#667085]"
              >
                {t('languageToggle')}
              </button>
              <Link to="/doctors" onClick={() => setMobileOpen(false)}>
                <Button variant="primary" size="sm">
                  {t('nav.bookAppointment')}
                </Button>
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="bg-white border-t border-[#E4EAF1] py-8 mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-[#667085]">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-[#172B4D] font-display">{t('brand')}</span>
            <span aria-hidden="true">·</span>
            <span>{t('landing.footerCopy')}</span>
          </div>
          <div className="flex items-center gap-6">
            <Link to="/specialties" className="hover:text-[#1769AA]">
              {t('nav.specialties')}
            </Link>
            <Link to="/doctors" className="hover:text-[#1769AA]">
              {t('nav.doctors')}
            </Link>
            <Link to="/login" className="hover:text-[#1769AA]">
              {t('nav.signIn')}
            </Link>
            {!isAuthenticated && (
              <Link to="/register" className="hover:text-[#1769AA]">
                {t('nav.register')}
              </Link>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
