import { Link, Outlet } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';

export function AuthLayout() {
  const { t, toggleLanguage } = useLanguage();

  return (
    <div className="min-h-screen bg-[#F5F8FC] flex flex-col">
      <header className="h-16 px-4 sm:px-8 flex items-center justify-between border-b border-[#E4EAF1] bg-white">
        <Link to="/" className="text-xl font-bold text-[#172B4D] font-display">
          {t('brand')}
        </Link>
        <div className="flex items-center gap-5 text-sm font-medium text-[#667085]">
          <Link to="/doctors" className="hover:text-[#1769AA]">
            {t('nav.doctors')}
          </Link>
          <button
            type="button"
            onClick={toggleLanguage}
            className="hover:text-[#1769AA] cursor-pointer"
          >
            {t('languageToggle')}
          </button>
        </div>
      </header>
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
