import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { authService } from '../../services/authService';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/FormFields';
import { validateEmail } from '../../utils/validators';

export function ForgotPasswordPage() {
  const { t } = useLanguage();
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!validateEmail(email)) {
      setError(t('errors.validation.invalidEmail'));
      return;
    }
    setLoading(true);
    try {
      await authService.forgotPassword(email);
      setSubmitted(true);
    } catch (err) {
      if (err?.status === 429) {
        setError(t('errors.rateLimit', { seconds: err.retryAfter || 60 }));
      } else {
        setError(err?.message || t('errors.generic'));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="space-y-5" padding="p-6 sm:p-7">
      <div>
        <h1 className="text-xl font-bold text-[#172B4D] font-display">{t('auth.forgotTitle')}</h1>
        <p className="text-sm text-[#667085] mt-1">{t('auth.forgotSubtitle')}</p>
      </div>

      {submitted ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#ECFDF3] border border-[#BBF7D0] text-sm text-[#15803D]">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{t('auth.resetSuccess')}</span>
          </div>
          <Link to="/reset-password" className="block">
            <Button variant="secondary" className="w-full">
              {t('auth.resetTitle')}
            </Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            type="email"
            label={t('auth.email')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={error}
            required
          />
          <Button type="submit" variant="primary" size="lg" className="w-full" loading={loading}>
            {t('auth.sendResetBtn')}
          </Button>
        </form>
      )}

      <p className="text-center text-sm text-[#667085]">
        <Link to="/login" className="font-medium text-[#1769AA] hover:underline">
          {t('nav.signIn')}
        </Link>
      </p>
    </Card>
  );
}
