import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { authService } from '../../services/authService';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/FormFields';

export function VerifyEmailPage() {
  const { isAuthenticated, refreshUser } = useAuth();
  const { t } = useLanguage();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const urlToken = searchParams.get('token');

  const [manualToken, setManualToken] = useState(urlToken || '');
  const [status, setStatus] = useState(urlToken ? 'loading' : 'idle');
  const [requesting, setRequesting] = useState(false);

  const submitVerification = async (tokenValue) => {
    if (!tokenValue) return;
    setStatus('loading');
    try {
      await authService.verifyEmail(tokenValue);
      if (isAuthenticated) {
        await refreshUser();
      }
      setStatus('success');
    } catch {
      setStatus('error');
    }
  };

  useEffect(() => {
    if (urlToken) {
      submitVerification(urlToken);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlToken]);

  const handleRequestVerification = async () => {
    setRequesting(true);
    try {
      await authService.requestEmailVerification();
      showToast(t('auth.resendSuccess'), 'success');
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setRequesting(false);
    }
  };

  return (
    <Card className="space-y-5 text-center" padding="p-6 sm:p-8">
      <h1 className="text-xl font-bold text-[#172B4D] font-display">{t('auth.verifyTitle')}</h1>

      {status === 'loading' && (
        <p className="text-sm text-[#667085]">{t('auth.verifyProcessing')}</p>
      )}

      {status === 'success' && (
        <div className="space-y-4">
          <CheckCircle2 className="w-11 h-11 text-[#15803D] mx-auto" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-[#172B4D]">{t('auth.verifySuccessTitle')}</h2>
            <p className="text-sm text-[#667085] mt-1">{t('auth.verifySuccessDesc')}</p>
          </div>
          <Link to={isAuthenticated ? '/patient/dashboard' : '/login'} className="block">
            <Button variant="primary" className="w-full">
              {isAuthenticated ? t('nav.dashboard') : t('nav.signIn')}
            </Button>
          </Link>
        </div>
      )}

      {(status === 'error' || status === 'idle') && (
        <div className="space-y-4 text-start">
          {status === 'error' && (
            <div className="text-center space-y-2">
              <XCircle className="w-11 h-11 text-[#B91C1C] mx-auto" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#172B4D]">{t('auth.verifyFailTitle')}</h2>
              <p className="text-sm text-[#667085]">{t('auth.verifyFailDesc')}</p>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitVerification(manualToken.trim());
            }}
            className="space-y-3"
          >
            <Input
              label={t('auth.tokenLabel')}
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              required
            />
            <Button type="submit" variant="primary" className="w-full">
              {t('common.confirm')}
            </Button>
          </form>

          <div className="pt-3 border-t border-[#E4EAF1]">
            {isAuthenticated ? (
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                loading={requesting}
                onClick={handleRequestVerification}
              >
                {t('auth.requestVerifyBtn')}
              </Button>
            ) : (
              <Link to="/login" className="block text-center text-sm font-medium text-[#1769AA] hover:underline">
                {t('nav.signIn')}
              </Link>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
