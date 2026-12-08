import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { getPrimaryRole, ROLE_HOME_ROUTES, USER_ROLES } from '../../constants/roles';
import { isMockMode } from '../../services/apiClient';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/FormFields';
import { validateEmail } from '../../utils/validators';

export function LoginPage() {
  const { login } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);

  const showMockHelpers = isMockMode();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!validateEmail(email)) {
      setFormError(t('errors.validation.invalidEmail'));
      return;
    }
    if (!password) {
      setFormError(t('common.required'));
      return;
    }

    setLoading(true);
    try {
      const res = await login({ email, password });
      const primary = getPrimaryRole(res?.user);
      const redirectTo =
        location.state?.from?.pathname ||
        ROLE_HOME_ROUTES[primary] ||
        '/patient/dashboard';
      navigate(redirectTo, { replace: true });
    } catch (err) {
      if (err?.status === 429) {
        setFormError(t('errors.rateLimit', { seconds: err.retryAfter || 60 }));
      } else if (err?.status === 403) {
        setFormError(err.message || t('errors.forbidden'));
      } else if (err?.status === 401) {
        setFormError(err.message || t('errors.unauthorized'));
      } else if (err?.status === 0) {
        setFormError(t('errors.network'));
      } else {
        setFormError(err?.message || t('errors.generic'));
      }
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoEmail) => {
    setEmail(demoEmail);
    setPassword('MediBook@2026');
    setFormError('');
  };

  return (
    <Card className="space-y-6" padding="p-6 sm:p-7">
      <div>
        <h1 className="text-xl font-bold text-[#172B4D] font-display">{t('auth.loginTitle')}</h1>
        <p className="text-sm text-[#667085] mt-1">{t('auth.loginSubtitle')}</p>
      </div>

      {formError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#991B1B]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          type="email"
          name="email"
          label={t('auth.email')}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@example.com"
          required
        />

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="login-password" className="text-sm font-medium text-[#1D2939]">
              {t('auth.password')}
            </label>
            <Link to="/forgot-password" className="text-xs font-medium text-[#1769AA] hover:underline">
              {t('auth.forgotPasswordLink')}
            </Link>
          </div>
          <input
            id="login-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-[#E4EAF1] rounded-lg text-[#1D2939] focus:outline-none focus:border-[#1769AA] focus:ring-2 focus:ring-[#1769AA]/20"
          />
        </div>

        <Button type="submit" variant="primary" size="lg" className="w-full" loading={loading}>
          {t('auth.signInBtn')}
        </Button>
      </form>

      {showMockHelpers && (
        <div className="pt-4 border-t border-[#E4EAF1] space-y-2.5">
          <p className="text-xs font-medium text-[#667085]">{t('auth.quickDemoTitle')}</p>
          <div className="grid grid-cols-3 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fillDemo('patient@medibook.health')}
            >
              {t(`roles.${USER_ROLES.PATIENT}`)}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fillDemo('doctor@medibook.health')}
            >
              {t(`roles.${USER_ROLES.DOCTOR}`)}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fillDemo('admin@medibook.health')}
            >
              {t(`roles.${USER_ROLES.ADMIN}`)}
            </Button>
          </div>
        </div>
      )}

      <p className="text-center text-sm text-[#667085]">
        {t('auth.noAccount')}{' '}
        <Link to="/register" className="font-medium text-[#1769AA] hover:underline">
          {t('nav.register')}
        </Link>
      </p>
    </Card>
  );
}
