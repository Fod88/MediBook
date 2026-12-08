import { useEffect, useState } from 'react';
import { Bell, CheckCheck, Settings2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { notificationService } from '../../services/notificationService';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import { formatDateTime, getEntityId, getLocalizedField } from '../../utils/formatters';

export function NotificationsPage() {
  const { lang, t } = useLanguage();
  const { user, refreshUser, updateUserState } = useAuth();
  const { showToast } = useToast();

  const { data, loading, error, refetch } = useAsync(
    () => notificationService.list(),
    []
  );

  const [emailNotificationsEnabled, setEmailNotificationsEnabled] = useState(
    user?.emailNotificationsEnabled !== false
  );
  const [whatsappOptIn, setWhatsappOptIn] = useState(Boolean(user?.whatsappOptIn));
  const [savingPrefs, setSavingPrefs] = useState(false);

  useEffect(() => {
    setEmailNotificationsEnabled(user?.emailNotificationsEnabled !== false);
    setWhatsappOptIn(Boolean(user?.whatsappOptIn));
  }, [user?.emailNotificationsEnabled, user?.whatsappOptIn]);

  const notifications = data?.notifications || [];

  const handleMarkRead = async (id) => {
    try {
      await notificationService.markRead(id);
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    }
  };

  const handleMarkAll = async () => {
    try {
      await notificationService.markAllRead();
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    }
  };

  const handleSavePreferences = async (e) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      const res = await notificationService.updatePreferences({
        emailNotificationsEnabled,
        whatsappOptIn,
      });
      const updatedPrefs = res?.preferences;
      if (user) {
        updateUserState({
          ...user,
          emailNotificationsEnabled:
            updatedPrefs?.emailNotificationsEnabled ?? emailNotificationsEnabled,
          whatsappOptIn: updatedPrefs?.whatsappOptIn ?? whatsappOptIn,
        });
      }
      refreshUser().catch(() => {});
      showToast(t('notifications.preferencesSaved'), 'success');
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  if (loading) return <TableSkeleton rows={4} />;
  if (error) return <ErrorState message={error.message} onRetry={refetch} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#172B4D] font-display">
            {t('notifications.title')}
          </h1>
          <p className="text-sm text-[#667085] mt-1">{t('notifications.subtitle')}</p>
        </div>
        {notifications.some((n) => !n.isRead) && (
          <Button variant="outline" size="sm" onClick={handleMarkAll}>
            <CheckCheck className="w-4 h-4" aria-hidden="true" />
            <span>{t('notifications.markAllRead')}</span>
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Notifications Feed */}
        <div className="lg:col-span-8">
          {notifications.length === 0 ? (
            <EmptyState icon={Bell} title={t('notifications.empty')} />
          ) : (
            <Card padding="p-0" className="divide-y divide-[#E4EAF1]">
              {notifications.map((n) => {
                const nid = getEntityId(n);
                const messageText = n.message || getLocalizedField(n, 'body', lang) || '';
                return (
                  <div
                    key={nid}
                    className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      n.isRead ? 'bg-white' : 'bg-[#EAF3FB]/40'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-semibold text-[#172B4D]">
                        {getLocalizedField(n, 'title', lang)}
                      </p>
                      <p className="text-sm text-[#667085]">{messageText}</p>
                      <div className="flex items-center gap-2 text-xs text-[#667085] pt-1 tabular-nums">
                        <span>{formatDateTime(n.createdAt, lang)}</span>
                        {n.channel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {t('notifications.channelLabel')}: {n.channel}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    {!n.isRead && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleMarkRead(nid)}
                        className="shrink-0"
                      >
                        {t('notifications.markRead')}
                      </Button>
                    )}
                  </div>
                );
              })}
            </Card>
          )}
        </div>

        {/* Notification Preferences */}
        <Card className="lg:col-span-4 space-y-4 lg:sticky lg:top-24">
          <div className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-[#1769AA]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#172B4D] font-display">
              {t('notifications.preferencesTitle')}
            </h2>
          </div>

          <form onSubmit={handleSavePreferences} className="space-y-4">
            <label className="flex items-start gap-3 text-sm text-[#1D2939] cursor-pointer">
              <input
                type="checkbox"
                checked={emailNotificationsEnabled}
                onChange={(e) => setEmailNotificationsEnabled(e.target.checked)}
                className="mt-0.5 rounded border-[#CBD5E1] text-[#1769AA] focus:ring-[#1769AA]"
              />
              <span>{t('notifications.emailEnabled')}</span>
            </label>

            <div className="space-y-1.5">
              <label className="flex items-start gap-3 text-sm text-[#1D2939] cursor-pointer">
                <input
                  type="checkbox"
                  checked={whatsappOptIn}
                  onChange={(e) => setWhatsappOptIn(e.target.checked)}
                  className="mt-0.5 rounded border-[#CBD5E1] text-[#1769AA] focus:ring-[#1769AA]"
                />
                <span>{t('notifications.whatsappOptIn')}</span>
              </label>
              <p className="text-xs text-[#667085] ps-6">{t('notifications.whatsappPhoneHint')}</p>
            </div>

            <Button type="submit" variant="primary" size="sm" loading={savingPrefs} className="w-full">
              {t('notifications.savePreferences')}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
