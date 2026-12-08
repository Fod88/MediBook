import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { authService } from '../../services/authService';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/FormFields';
import { validatePassword } from '../../utils/validators';

export function ResetPasswordPage() {
  const { t } = useLanguage();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [token, setToken] = useState(searchParams.get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!token.trim()) {
      setError(t('common.required'));
      return;
    }
    if (!validatePassword(newPassword)) {
      setError(t('errors.validation.weakPassword'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t('errors.validation.passwordMismatch'));
      return;
    }
    setLoading(true);
    try {
      await authService.resetPassword({ token: token.trim(), newPassword });
      showToast(t('auth.updatePasswordBtn'), 'success');
      navigate('/login');
    } catch (err) {
      setError(err?.message || t('errors.generic'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="space-y-5" padding="p-6 sm:p-7">
      <div>
        <h1 className="text-xl font-bold text-[#172B4D] font-display">{t('auth.resetTitle')}</h1>
        <p className="text-sm text-[#667085] mt-1">{t('auth.resetSubtitle')}</p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#991B1B]">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label={t('auth.tokenLabel')}
          value={token}
          onChange={(e) => setToken(e.target.value)}
          required
        />
        <Input
          type="password"
          label={t('auth.newPassword')}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
        />
        <Input
          type="password"
          label={t('auth.confirmPassword')}
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
        />
        <Button type="submit" variant="primary" size="lg" className="w-full" loading={loading}>
          {t('auth.updatePasswordBtn')}
        </Button>
      </form>

      <p className="text-center text-sm text-[#667085]">
        <Link to="/login" className="font-medium text-[#1769AA] hover:underline">
          {t('nav.signIn')}
        </Link>
      </p>
    </Card>
  );
}
