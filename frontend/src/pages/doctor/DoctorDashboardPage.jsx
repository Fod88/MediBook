import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  Power,
  Star,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { appointmentService } from '../../services/appointmentService';
import { doctorApplicationService } from '../../services/doctorApplicationService';
import { doctorService } from '../../services/doctorService';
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

export function DoctorDashboardPage() {
  const { lang, t } = useLanguage();
  const { user } = useAuth();
  const { showToast } = useToast();

  const { data: aptData, loading, error, refetch } = useAsync(
    () => appointmentService.listDoctorAppointments(),
    []
  );
  const [application, setApplication] = useState(null);
  const [profile, setProfile] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [selectedAptId, setSelectedAptId] = useState('');
  const [updatingAptId, setUpdatingAptId] = useState(null);
  const [togglingAccepting, setTogglingAccepting] = useState(false);

  useEffect(() => {
    let mounted = true;
    doctorApplicationService
      .getMyApplication()
      .then((res) => {
        if (mounted) setApplication(res?.application || null);
      })
      .catch(() => {});

    doctorService
      .getMyProfile()
      .then((res) => {
        if (mounted && res?.doctor) {
          setProfile(res.doctor);
          return getEntityId(res.doctor);
        }
        return doctorService.resolveMyDoctorId(user);
      })
      .then((docId) => {
        if (docId) {
          return doctorService.getReviews(docId);
        }
        return null;
      })
      .then((res) => {
        if (mounted && res?.reviews) setReviews(res.reviews);
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [user]);

  const appointments = aptData?.appointments || [];

  useEffect(() => {
    if (appointments.length === 0) {
      setSelectedAptId('');
      return;
    }
    const stillExists = appointments.some((a) => getEntityId(a) === selectedAptId);
    if (!stillExists) {
      setSelectedAptId(getEntityId(appointments[0]));
    }
  }, [appointments, selectedAptId]);

  const handleAppointmentStatus = async (aptId, nextStatus) => {
    setUpdatingAptId(aptId);
    try {
      await appointmentService.updateDoctorStatus(aptId, nextStatus);
      showToast(t(`statuses.${nextStatus}`), 'success');
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setUpdatingAptId(null);
    }
  };

  const handleToggleAccepting = async () => {
    if (!profile) return;
    setTogglingAccepting(true);
    try {
      const nextVal = !profile.isAcceptingAppointments;
      const res = await doctorService.updateMyProfile({ isAcceptingAppointments: nextVal });
      setProfile(res?.doctor || { ...profile, isAcceptingAppointments: nextVal });
      showToast(nextVal ? t('doctor.acceptingYes') : t('doctor.acceptingNo'), 'success');
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setTogglingAccepting(false);
    }
  };

  if (loading) return <TableSkeleton rows={5} />;
  if (error) return <ErrorState message={error.message} onRetry={refetch} />;

  const confirmed = appointments.filter((a) => a.status === APPOINTMENT_STATUSES.CONFIRMED);
  const completed = appointments.filter((a) => a.status === APPOINTMENT_STATUSES.COMPLETED);
  const pending = appointments.filter(
    (a) =>
      a.status === APPOINTMENT_STATUSES.PENDING ||
      a.status === APPOINTMENT_STATUSES.PENDING_PAYMENT
  );

  const ratingValue =
    profile?.ratingAverage != null && Number(profile.ratingCount || 0) > 0
      ? Number(profile.ratingAverage).toFixed(1)
      : reviews.length > 0
        ? (reviews.reduce((s, r) => s + Number(r.rating || 0), 0) / reviews.length).toFixed(1)
        : '—';

  const stats = [
    { label: t('doctor.todayAppointments'), value: confirmed.length, icon: Calendar },
    { label: t('doctor.pendingAppointments'), value: pending.length, icon: CalendarClock },
    { label: t('doctor.monthlyEarnings'), value: completed.length, icon: CheckCircle2 },
    { label: t('doctor.averageRating'), value: ratingValue, icon: Star },
  ];

  const selectedApt =
    appointments.find((a) => getEntityId(a) === selectedAptId) || appointments[0] || null;
  const selectedEndPassed = selectedApt?.endAt ? new Date(selectedApt.endAt) <= new Date() : false;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#172B4D] font-display">
            {t('doctor.overviewTitle')}
          </h1>
          <p className="text-xs text-[#667085] mt-1">{t('common.cairoTimezoneNote')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/doctor/availability">
            <Button variant="outline" size="sm" className="whitespace-nowrap shrink-0">
              {t('nav.availability')}
            </Button>
          </Link>
          <Link to="/doctor/appointments">
            <Button variant="primary" size="sm" className="whitespace-nowrap shrink-0">
              {t('nav.appointments')}
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <Card key={s.label} className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-[#667085]">{s.label}</p>
                <p className="text-2xl font-bold text-[#172B4D] font-display mt-1 tabular-nums">
                  {typeof s.value === 'number' ? formatNumber(s.value, lang) : s.value}
                </p>
              </div>
              <Icon className="w-5 h-5 text-[#1769AA] shrink-0" aria-hidden="true" />
            </Card>
          );
        })}
      </div>

      {/* Concept A Split-Pane Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Master Queue */}
        <Card className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[#172B4D] font-display">
              {t('doctor.appointmentsTitle')}
            </h2>
            <Link
              to="/doctor/appointments"
              className="text-xs font-medium text-[#1769AA] hover:underline whitespace-nowrap shrink-0"
            >
              {t('common.all')}
            </Link>
          </div>
          {appointments.length === 0 ? (
            <p className="text-sm text-[#667085] py-8 text-center">{t('common.noData')}</p>
          ) : (
            <div className="divide-y divide-[#E4EAF1]">
              {appointments.slice(0, 8).map((apt) => {
                const aptId = getEntityId(apt);
                const isSelected = aptId === getEntityId(selectedApt);
                const patientLabel =
                  getLocalizedField(apt, 'patientName', lang) ||
                  getLocalizedField(apt.patient, 'name', lang) ||
                  t('roles.patient');
                return (
                  <button
                    key={aptId}
                    type="button"
                    onClick={() => setSelectedAptId(aptId)}
                    className={`w-full text-start px-3 py-3 rounded-lg transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                      isSelected ? 'bg-[#EAF3FB]' : 'hover:bg-[#F5F8FC]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#172B4D] truncate">{patientLabel}</p>
                      <p className="text-xs text-[#667085] tabular-nums mt-0.5">
                        {formatDate(apt.startAt, lang)} · {formatTime(apt.startAt, lang)}
                      </p>
                    </div>
                    <StatusText status={apt.status} />
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {/* Right Detail Inspector + Clinic Status */}
        <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#172B4D] font-display">
                {t('common.viewDetails')}
              </h2>
              {selectedApt && <StatusText status={selectedApt.status} />}
            </div>

            {!selectedApt ? (
              <p className="text-sm text-[#667085] py-4">{t('doctor.selectAppointmentHint')}</p>
            ) : (
              <div className="space-y-4">
                <div className="p-3.5 rounded-lg bg-[#F5F8FC] border border-[#E4EAF1] space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#667085]">{t('roles.patient')}</span>
                    <span className="font-semibold text-[#172B4D]">
                      {getLocalizedField(selectedApt, 'patientName', lang) ||
                        getLocalizedField(selectedApt.patient, 'name', lang) ||
                        '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#667085]">{t('common.date')}</span>
                    <span className="font-medium text-[#1D2939] tabular-nums">
                      {formatDate(selectedApt.startAt, lang)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#667085]">{t('common.time')}</span>
                    <span className="font-mono-tabular text-xs font-medium text-[#1D2939]">
                      {formatTime(selectedApt.startAt, lang)} – {formatTime(selectedApt.endAt, lang)}
                    </span>
                  </div>
                  {selectedApt.consultationFee != null && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#667085]">{t('common.consultationFee')}</span>
                      <span className="font-semibold text-[#172B4D] tabular-nums">
                        {formatCurrency(
                          selectedApt.consultationFee,
                          selectedApt.currency || 'EGP',
                          lang
                        )}
                      </span>
                    </div>
                  )}
                </div>

                {selectedApt.cancellationReason && (
                  <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] p-3 rounded-lg border border-[#FECACA]">
                    {selectedApt.cancellationReason}
                  </p>
                )}

                {selectedApt.status === APPOINTMENT_STATUSES.CONFIRMED && !selectedEndPassed && (
                  <p className="text-xs text-[#667085] bg-[#F5F8FC] p-3 rounded-lg border border-[#E4EAF1]">
                    {t('doctor.endBeforeActionNote')}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E4EAF1]">
                  {selectedApt.status === APPOINTMENT_STATUSES.CONFIRMED && (
                    <>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={!selectedEndPassed}
                        loading={updatingAptId === getEntityId(selectedApt)}
                        onClick={() =>
                          handleAppointmentStatus(
                            getEntityId(selectedApt),
                            APPOINTMENT_STATUSES.COMPLETED
                          )
                        }
                      >
                        {t('doctor.completeVisit')}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!selectedEndPassed}
                        loading={updatingAptId === getEntityId(selectedApt)}
                        onClick={() =>
                          handleAppointmentStatus(
                            getEntityId(selectedApt),
                            APPOINTMENT_STATUSES.NO_SHOW
                          )
                        }
                      >
                        {t('doctor.noShowVisit')}
                      </Button>
                    </>
                  )}
                  <Link to={`/appointments/${getEntityId(selectedApt)}`} className="ms-auto">
                    <Button variant="secondary" size="sm">
                      {t('common.viewDetails')}
                    </Button>
                  </Link>
                </div>
              </div>
            )}
          </Card>

          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-[#1769AA]" aria-hidden="true" />
                <h2 className="text-base font-semibold text-[#172B4D] font-display">
                  {profile ? t('doctor.clinicProfileTitle') : t('doctor.applicationStatus')}
                </h2>
              </div>
              {profile?.verification?.status && <StatusText status={profile.verification.status} />}
            </div>

            {profile && (
              <div className="p-3.5 rounded-lg bg-[#F5F8FC] border border-[#E4EAF1] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#667085]">{t('doctor.acceptingAppointments')}</p>
                    <p className="text-sm font-semibold text-[#172B4D] mt-0.5">
                      {profile.isAcceptingAppointments
                        ? t('doctor.acceptingYes')
                        : t('doctor.acceptingNo')}
                    </p>
                  </div>
                  <Button
                    variant={profile.isAcceptingAppointments ? 'outline' : 'primary'}
                    size="sm"
                    loading={togglingAccepting}
                    onClick={handleToggleAccepting}
                    className="whitespace-nowrap shrink-0"
                  >
                    <Power className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {profile.isAcceptingAppointments
                        ? t('statuses.inactive')
                        : t('statuses.active')}
                    </span>
                  </Button>
                </div>
                {profile.clinicAddress && (
                  <p className="text-xs text-[#667085]">{profile.clinicAddress}</p>
                )}
              </div>
            )}

            {application && (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#667085]">{t('doctor.applicationStatus')}</span>
                  <StatusText status={application.status} />
                </div>
                {(application.specialtyName || application.specialty) && (
                  <p className="text-[#667085]">
                    {t('doctor.specialtyLabel')}:{' '}
                    <span className="font-medium text-[#1D2939]">
                      {application.specialtyName ||
                        (typeof application.specialty === 'object'
                          ? getLocalizedField(application.specialty, 'name', lang)
                          : application.specialty)}
                    </span>
                  </p>
                )}
              </div>
            )}

            <Link to="/doctor/application" className="block">
              <Button variant="secondary" size="sm" className="w-full">
                {t('doctor.completeApplicationBtn')}
              </Button>
            </Link>
          </Card>
        </div>
      </div>
    </div>
  );
}
