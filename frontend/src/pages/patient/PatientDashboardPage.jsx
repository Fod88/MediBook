import { Link } from 'react-router-dom';
import { Bell, Calendar, ListChecks, MessageSquare } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAsync } from '../../hooks/useAsync';
import { appointmentService } from '../../services/appointmentService';
import { waitlistService } from '../../services/waitlistService';
import { notificationService } from '../../services/notificationService';
import { messagingService } from '../../services/messagingService';
import { APPOINTMENT_STATUSES } from '../../constants/statuses';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { StatusText } from '../../components/ui/StatusText';
import { ErrorState, TableSkeleton } from '../../components/ui/States';
import {
  formatCurrency,
  formatDate,
  formatNumber,
  formatTime,
  getEntityId,
  getLocalizedField,
} from '../../utils/formatters';

export function PatientDashboardPage() {
  const { lang, t } = useLanguage();

  const { data: aptData, loading, error, refetch } = useAsync(
    () => appointmentService.listPatientAppointments(),
    []
  );
  const { data: wlData } = useAsync(() => waitlistService.listMyWaitlist(), []);
  const { data: notifData } = useAsync(() => notificationService.list(), []);
  const { data: unreadData } = useAsync(() => notificationService.getUnreadCount(), []);
  const { data: convData } = useAsync(() => messagingService.listConversations(), []);

  if (loading) return <TableSkeleton rows={5} />;
  if (error) return <ErrorState message={error.message} onRetry={refetch} />;

  const appointments = aptData?.appointments || [];
  const upcoming = appointments.filter(
    (a) =>
      a.status === APPOINTMENT_STATUSES.CONFIRMED ||
      a.status === APPOINTMENT_STATUSES.PENDING_PAYMENT ||
      a.status === APPOINTMENT_STATUSES.PENDING
  );
  const completed = appointments.filter((a) => a.status === APPOINTMENT_STATUSES.COMPLETED);
  const waitlistEntries = wlData?.entries || [];
  const notifications = notifData?.notifications || [];
  const unreadNotifs = unreadData?.count;
  const unreadMessages = (convData?.conversations || []).reduce(
    (sum, c) => sum + (c.unreadCount || 0),
    0
  );

  const nextVisit = upcoming[0] || null;
  const nextVisitId = getEntityId(nextVisit);

  const stats = [
    { label: t('patient.upcomingCount'), value: upcoming.length, icon: Calendar },
    { label: t('patient.completedCount'), value: completed.length, icon: Calendar },
    { label: t('patient.waitlistCount'), value: waitlistEntries.length, icon: ListChecks },
    { label: t('patient.unreadMessages'), value: unreadMessages, icon: MessageSquare },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-[#172B4D] font-display">{t('patient.welcome')}</h1>
        <Link to="/doctors">
          <Button variant="primary" size="sm">
            {t('patient.findDoctorAction')}
          </Button>
        </Link>
      </div>

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <Card key={s.label} className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-[#667085]">{s.label}</p>
                <p className="text-2xl font-bold text-[#172B4D] font-display mt-1 tabular-nums">
                  {formatNumber(s.value, lang)}
                </p>
              </div>
              <Icon className="w-5 h-5 text-[#1769AA] shrink-0" aria-hidden="true" />
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Next Scheduled Visit */}
        <Card className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#172B4D] font-display">
              {t('patient.nextVisitTitle')}
            </h2>
            <Link to="/patient/appointments" className="text-xs font-medium text-[#1769AA] hover:underline">
              {t('nav.appointments')}
            </Link>
          </div>

          {!nextVisit ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-[#667085]">{t('patient.noUpcoming')}</p>
              <Link to="/doctors">
                <Button variant="secondary" size="sm">
                  {t('patient.findDoctorAction')}
                </Button>
              </Link>
            </div>
          ) : (
            <div className="border border-[#E4EAF1] rounded-xl p-4 bg-[#F5F8FC] space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-base font-semibold text-[#172B4D] font-display">
                    {getLocalizedField(nextVisit, 'doctorName', lang) ||
                      getLocalizedField(nextVisit.doctor, 'name', lang)}
                  </p>
                  <p className="text-xs text-[#1769AA] mt-0.5">
                    {getLocalizedField(nextVisit, 'specialtyName', lang) ||
                      getLocalizedField(nextVisit, 'specialty', lang) ||
                      getLocalizedField(nextVisit.doctor, 'specialty', lang)}
                  </p>
                </div>
                <StatusText status={nextVisit.status} />
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-[#667085] tabular-nums">
                <span>{formatDate(nextVisit.startAt, lang)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  {formatTime(nextVisit.startAt, lang)} – {formatTime(nextVisit.endAt, lang)}
                </span>
                {(nextVisit.fee ?? nextVisit.consultationFee) !== undefined && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#172B4D]">
                      {formatCurrency(
                        nextVisit.fee ?? nextVisit.consultationFee,
                        nextVisit.currency || 'EGP',
                        lang
                      )}
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <Link to={`/appointments/${nextVisitId}`}>
                  <Button variant="outline" size="sm">
                    {t('common.viewDetails')}
                  </Button>
                </Link>
                {nextVisit.status === APPOINTMENT_STATUSES.PENDING_PAYMENT && (
                  <Link to={`/patient/checkout/${nextVisitId}`}>
                    <Button variant="primary" size="sm">
                      {t('patient.payNow')}
                    </Button>
                  </Link>
                )}
              </div>
            </div>
          )}
        </Card>

        {/* Recent Notifications */}
        <Card className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#172B4D] font-display flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#1769AA]" aria-hidden="true" />
              <span>
                {t('patient.recentNotifications')}
                {typeof unreadNotifs === 'number' && unreadNotifs > 0
                  ? ` (${formatNumber(unreadNotifs, lang)})`
                  : ''}
              </span>
            </h2>
            <Link to="/patient/notifications" className="text-xs font-medium text-[#1769AA] hover:underline">
              {t('common.all')}
            </Link>
          </div>

          {notifications.length === 0 ? (
            <p className="text-sm text-[#667085] py-6 text-center">{t('notifications.empty')}</p>
          ) : (
            <div className="divide-y divide-[#E4EAF1]">
              {notifications.slice(0, 4).map((n) => (
                <div key={getEntityId(n)} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <p className="text-sm font-medium text-[#172B4D]">
                    {getLocalizedField(n, 'title', lang)}
                  </p>
                  <p className="text-xs text-[#667085] line-clamp-2">
                    {n.message || getLocalizedField(n, 'body', lang)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
