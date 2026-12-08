import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { authService } from '../../services/authService';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/FormFields';
import {
  normalizePhoneNumber,
  validatePassword,
  validatePhone,
} from '../../utils/validators';

export function ProfilePage() {
  const { user, refreshUser, updateUserState } = useAuth();
  const { t } = useLanguage();
  const { showToast } = useToast();

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const [requestingVerify, setRequestingVerify] = useState(false);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast(t('common.required'), 'error');
      return;
    }
    if (phone.trim() && !validatePhone(phone)) {
      showToast(t('errors.validation.invalidPhone'), 'error');
      return;
    }
    const normalizedPhone = normalizePhoneNumber(phone);
    setSavingProfile(true);
    try {
      const res = await authService.updateProfile({
        name: name.trim(),
        ...(normalizedPhone ? { phone: normalizedPhone } : {}),
      });
      if (res?.user) {
        updateUserState(res.user);
      } else {
        await refreshUser();
      }
      showToast(t('common.save'), 'success');
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!validatePassword(newPassword)) {
      showToast(t('errors.validation.weakPassword'), 'error');
      return;
    }
    setSavingPwd(true);
    try {
      await authService.changePassword({ currentPassword, newPassword });
      showToast(t('auth.updatePasswordBtn'), 'success');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setSavingPwd(false);
    }
  };

  const handleRequestEmailVerification = async () => {
    setRequestingVerify(true);
    try {
      await authService.requestEmailVerification();
      showToast(t('auth.resendSuccess'), 'success');
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setRequestingVerify(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B4D] font-display">
          {t('patient.profileTitle')}
        </h1>
        <p className="text-sm text-[#667085] mt-1">{t('patient.profileSubtitle')}</p>
      </div>

      {/* Email Verification Status */}
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {user?.isEmailVerified ? (
            <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0" aria-hidden="true" />
          )}
          <div>
            <p className="text-sm font-semibold text-[#172B4D]">
              {user?.isEmailVerified
                ? t('auth.emailVerifiedBadge')
                : t('auth.emailUnverifiedBadge')}
            </p>
            {!user?.isEmailVerified && (
              <p className="text-xs text-[#667085] mt-0.5">
                {t('auth.emailVerifyRequiredNotice')}
              </p>
            )}
          </div>
        </div>
        {!user?.isEmailVerified && (
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              loading={requestingVerify}
              onClick={handleRequestEmailVerification}
            >
              {t('auth.requestVerifyBtn')}
            </Button>
            <Link to="/verify-email">
              <Button variant="outline" size="sm">
                {t('auth.verifyTitle')}
              </Button>
            </Link>
          </div>
        )}
      </Card>

      <Card>
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <Input
            label={t('auth.fullName')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Input label={t('auth.email')} value={user?.email || ''} disabled />
          <Input
            type="tel"
            label={t('auth.phone')}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+201012345678"
          />
          <Button type="submit" variant="primary" loading={savingProfile}>
            {t('common.save')}
          </Button>
        </form>
      </Card>

      <Card className="space-y-4">
        <h2 className="text-base font-semibold text-[#172B4D] font-display">
          {t('patient.changePasswordTitle')}
        </h2>
        <form onSubmit={handleChangePassword} className="space-y-4">
          <Input
            type="password"
            label={t('patient.currentPassword')}
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
          />
          <Input
            type="password"
            label={t('auth.newPassword')}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />
          <Button type="submit" variant="secondary" loading={savingPwd}>
            {t('auth.updatePasswordBtn')}
          </Button>
        </form>
      </Card>
    </div>
  );
}
