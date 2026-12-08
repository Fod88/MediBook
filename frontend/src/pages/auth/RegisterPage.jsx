import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/FormFields';
import {
  normalizePhoneNumber,
  validateEmail,
  validatePassword,
  validatePhone,
} from '../../utils/validators';

export function RegisterPage() {
  const { register } = useAuth();
  const { t } = useLanguage();

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);
  const [registeredUser, setRegisteredUser] = useState(null);

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!form.name.trim()) {
      setFormError(t('common.required'));
      return;
    }
    if (!validateEmail(form.email)) {
      setFormError(t('errors.validation.invalidEmail'));
      return;
    }
    if (form.phone.trim() && !validatePhone(form.phone)) {
      setFormError(t('errors.validation.invalidPhone'));
      return;
    }
    if (!validatePassword(form.password)) {
      setFormError(t('errors.validation.weakPassword'));
      return;
    }
    if (form.password !== form.confirmPassword) {
      setFormError(t('errors.validation.passwordMismatch'));
      return;
    }

    const normalizedPhone = normalizePhoneNumber(form.phone);

    setLoading(true);
    try {
      const res = await register({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: normalizedPhone || undefined,
        password: form.password,
      });
      setRegisteredUser(res?.user || { email: form.email.trim() });
    } catch (err) {
      if (err?.status === 429) {
        setFormError(t('errors.rateLimit', { seconds: err.retryAfter || 60 }));
      } else {
        setFormError(err?.message || t('errors.generic'));
      }
    } finally {
      setLoading(false);
    }
  };

  if (registeredUser) {
    return (
      <Card className="space-y-5 text-center" padding="p-6 sm:p-8">
        <CheckCircle2 className="w-11 h-11 text-[#15803D] mx-auto" aria-hidden="true" />
        <div>
          <h1 className="text-xl font-bold text-[#172B4D] font-display">
            {t('auth.registerSuccessTitle')}
          </h1>
          <p className="text-sm text-[#667085] mt-2">{t('auth.registerSuccessDesc')}</p>
        </div>
        <Link to="/login" className="block">
          <Button variant="primary" size="lg" className="w-full">
            {t('auth.signInBtn')}
          </Button>
        </Link>
      </Card>
    );
  }

  return (
    <Card className="space-y-6" padding="p-6 sm:p-7">
      <div>
        <h1 className="text-xl font-bold text-[#172B4D] font-display">{t('auth.registerTitle')}</h1>
        <p className="text-sm text-[#667085] mt-1">{t('auth.registerSubtitle')}</p>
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
          name="name"
          label={t('auth.fullName')}
          value={form.name}
          onChange={handleChange('name')}
          required
        />
        <Input
          type="email"
          name="email"
          label={t('auth.email')}
          value={form.email}
          onChange={handleChange('email')}
          required
        />
        <Input
          type="tel"
          name="phone"
          label={t('auth.phone')}
          value={form.phone}
          onChange={handleChange('phone')}
          placeholder="+201001234567"
        />
        <Input
          type="password"
          name="password"
          label={t('auth.password')}
          value={form.password}
          onChange={handleChange('password')}
          required
        />
        <Input
          type="password"
          name="confirmPassword"
          label={t('auth.confirmPassword')}
          value={form.confirmPassword}
          onChange={handleChange('confirmPassword')}
          required
        />
        <Button type="submit" variant="primary" size="lg" className="w-full" loading={loading}>
          {t('auth.registerBtn')}
        </Button>
      </form>

      <p className="text-center text-sm text-[#667085]">
        {t('auth.hasAccount')}{' '}
        <Link to="/login" className="font-medium text-[#1769AA] hover:underline">
          {t('nav.signIn')}
        </Link>
      </p>
    </Card>
  );
}
