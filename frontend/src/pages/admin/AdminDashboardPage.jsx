import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, CreditCard, FileCheck2, Star, Users } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAsync } from '../../hooks/useAsync';
import { adminService } from '../../services/adminService';
import { specialtyService } from '../../services/specialtyService';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { StatusText } from '../../components/ui/StatusText';
import { ErrorState, TableSkeleton } from '../../components/ui/States';
import { formatCurrency, formatNumber, getEntityId, getLocalizedField } from '../../utils/formatters';

export function AdminDashboardPage() {
  const { lang, t } = useLanguage();
  const [selectedDoctorId, setSelectedDoctorId] = useState('');

  const { data, loading, error, refetch } = useAsync(async () => {
    const [overviewRes, doctorsRes, specialtiesRes] = await Promise.all([
      adminService.getAnalyticsOverview(),
      adminService.getDoctorAnalytics(),
      specialtyService.list().catch(() => ({ specialties: [] })),
    ]);
    return {
      overview: overviewRes?.overview || null,
      doctors: doctorsRes?.doctors || [],
      specialties: specialtiesRes?.specialties || [],
    };
  }, []);

  const doctors = data?.doctors || [];
  const specialties = data?.specialties || [];

  const specialtyMap = useMemo(() => {
    const map = {};
    for (const sp of specialties) {
      const id = getEntityId(sp);
      if (id) {
        map[id] = getLocalizedField(sp, 'name', lang) || sp.name;
      }
    }
    return map;
  }, [specialties, lang]);

  useEffect(() => {
    if (doctors.length === 0) {
      setSelectedDoctorId('');
      return;
    }
    const exists = doctors.some((d) => String(d.doctorId || getEntityId(d)) === selectedDoctorId);
    if (!exists) {
      setSelectedDoctorId(String(doctors[0].doctorId || getEntityId(doctors[0])));
    }
  }, [doctors, selectedDoctorId]);

  if (loading) return <TableSkeleton rows={5} />;
  if (error || !data?.overview) return <ErrorState message={error?.message} onRetry={refetch} />;

  const { overview } = data;
  const revenueEntries = overview.confirmedRevenueByCurrency || [];
  const revenueDisplay =
    revenueEntries.length === 0
      ? '—'
      : revenueEntries.map((item) => ({
          currency: item.currency,
          formatted: formatCurrency(item.amount, item.currency, lang),
        }));

  const totalAppointments = overview.appointments?.total ?? overview.totalAppointments;
  const totalUsers = overview.users?.total ?? overview.totalUsers;
  const activeDoctors = overview.users?.activeDoctors;
  const pendingApplications = overview.pendingApplicationsCount;
  const unresolvedPayments = overview.payments?.unresolvedCount ?? 0;
  const appByStatus = overview.applicationCountsByStatus || {};

  const selectedDoctor =
    doctors.find((d) => String(d.doctorId || getEntityId(d)) === selectedDoctorId) ||
    doctors[0] ||
    null;

  const resolveSpecialtyLabel = (doc) => {
    if (!doc) return '';
    if (doc.specialtyName) return doc.specialtyName;
    if (typeof doc.specialty === 'object' && doc.specialty) {
      return getLocalizedField(doc.specialty, 'name', lang);
    }
    if (typeof doc.specialty === 'string') {
      return specialtyMap[doc.specialty] || doc.specialty;
    }
    return '';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-[#172B4D] font-display">
          {t('admin.overviewTitle')}
        </h1>
        <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
          <Link to="/admin/applications" className="text-[#1769AA] hover:underline">
            {t('nav.doctorApplications')}
          </Link>
          <Link to="/admin/specialties" className="text-[#1769AA] hover:underline">
            {t('nav.specialties')}
          </Link>
          <Link to="/admin/payments" className="text-[#1769AA] hover:underline">
            {t('nav.payments')}
          </Link>
          <Link to="/admin/reviews" className="text-[#1769AA] hover:underline">
            {t('nav.reviews')}
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-[#667085]">{t('admin.totalRevenue')}</p>
            {typeof revenueDisplay === 'string' ? (
              <p className="text-xl sm:text-2xl font-bold text-[#172B4D] font-display mt-1 tabular-nums">
                {revenueDisplay}
              </p>
            ) : (
              <div className="mt-1 space-y-0.5">
                {revenueDisplay.map((entry) => (
                  <p
                    key={entry.currency}
                    className="text-lg sm:text-xl font-bold text-[#172B4D] font-display tabular-nums leading-tight"
                  >
                    {entry.formatted}
                  </p>
                ))}
              </div>
            )}
          </div>
          <CreditCard className="w-5 h-5 text-[#1769AA] shrink-0" aria-hidden="true" />
        </Card>

        <Card className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-[#667085]">{t('admin.totalAppointments')}</p>
            <p className="text-xl sm:text-2xl font-bold text-[#172B4D] font-display mt-1 tabular-nums">
              {totalAppointments != null ? formatNumber(totalAppointments, lang) : '—'}
            </p>
          </div>
          <Calendar className="w-5 h-5 text-[#1769AA] shrink-0" aria-hidden="true" />
        </Card>

        <Card className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-[#667085]">{t('admin.totalUsers')}</p>
            <p className="text-xl sm:text-2xl font-bold text-[#172B4D] font-display mt-1 tabular-nums">
              {totalUsers != null ? formatNumber(totalUsers, lang) : '—'}
            </p>
            {activeDoctors != null && (
              <p className="text-xs text-[#667085] mt-1 tabular-nums">
                {t('admin.activeDoctors')}: {formatNumber(activeDoctors, lang)}
              </p>
            )}
          </div>
          <Users className="w-5 h-5 text-[#1769AA] shrink-0" aria-hidden="true" />
        </Card>

        <Card className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-[#667085]">{t('admin.pendingApplications')}</p>
            <p className="text-xl sm:text-2xl font-bold text-[#172B4D] font-display mt-1 tabular-nums">
              {pendingApplications != null ? formatNumber(pendingApplications, lang) : '—'}
            </p>
            <p className="text-xs text-[#667085] mt-1 tabular-nums">
              {t('admin.unresolvedPayments')}: {formatNumber(unresolvedPayments, lang)}
            </p>
          </div>
          <FileCheck2 className="w-5 h-5 text-[#1769AA] shrink-0" aria-hidden="true" />
        </Card>
      </div>

      {/* Concept A Split-Pane Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Physician Performance Directory */}
        <Card className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[#172B4D] font-display">
              {t('admin.doctorAnalyticsTitle')}
            </h2>
          </div>

          {doctors.length === 0 ? (
            <p className="text-sm text-[#667085] py-6 text-center">{t('common.noData')}</p>
          ) : (
            <div className="divide-y divide-[#E4EAF1]">
              {doctors.map((doc) => {
                const docKey = String(doc.doctorId || getEntityId(doc) || doc.name);
                const isSelected = docKey === String(selectedDoctor?.doctorId || getEntityId(selectedDoctor));
                const aptCount = doc.appointmentsCount ?? doc.totalAppointments;
                return (
                  <button
                    key={docKey}
                    type="button"
                    onClick={() => setSelectedDoctorId(docKey)}
                    className={`w-full text-start px-3 py-3 rounded-lg transition-colors flex flex-wrap items-center justify-between gap-3 text-sm cursor-pointer ${
                      isSelected ? 'bg-[#EAF3FB]' : 'hover:bg-[#F5F8FC]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#172B4D] truncate">
                        {getLocalizedField(doc, 'name', lang) || doc.doctorName}
                      </p>
                      <p className="text-xs text-[#667085] truncate">
                        {resolveSpecialtyLabel(doc) || '—'}
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-xs tabular-nums shrink-0">
                      {aptCount != null && (
                        <span className="text-[#667085]">
                          {t('nav.appointments')}:{' '}
                          <strong className="text-[#172B4D]">{formatNumber(aptCount, lang)}</strong>
                        </span>
                      )}
                      {doc.ratingAverage != null && (
                        <span className="font-semibold text-[#1769AA] inline-flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                          {Number(doc.ratingAverage).toFixed(1)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {/* Right: Selected Physician Breakdown & Operations Pipeline */}
        <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
          <Card className="space-y-4">
            <h2 className="text-base font-semibold text-[#172B4D] font-display">
              {t('common.viewDetails')}
            </h2>
            {!selectedDoctor ? (
              <p className="text-sm text-[#667085]">{t('admin.selectRecordHint')}</p>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="text-base font-semibold text-[#172B4D]">
                    {getLocalizedField(selectedDoctor, 'name', lang) || selectedDoctor.doctorName}
                  </p>
                  <p className="text-xs text-[#667085] mt-0.5">
                    {resolveSpecialtyLabel(selectedDoctor) || '—'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs bg-[#F5F8FC] p-3.5 rounded-lg border border-[#E4EAF1]">
                  <div>
                    <p className="text-[#667085]">{t('admin.totalAppointments')}</p>
                    <p className="text-base font-bold text-[#172B4D] tabular-nums mt-0.5">
                      {formatNumber(selectedDoctor.totalAppointments ?? 0, lang)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#667085]">{t('statuses.confirmed')}</p>
                    <p className="text-base font-bold text-[#172B4D] tabular-nums mt-0.5">
                      {formatNumber(selectedDoctor.confirmedAppointments ?? 0, lang)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#667085]">{t('statuses.cancelled')}</p>
                    <p className="text-base font-bold text-[#172B4D] tabular-nums mt-0.5">
                      {formatNumber(selectedDoctor.cancelledAppointments ?? 0, lang)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#667085]">{t('nav.reviews')}</p>
                    <p className="text-base font-bold text-[#1769AA] tabular-nums mt-0.5">
                      {selectedDoctor.ratingAverage != null
                        ? `${Number(selectedDoctor.ratingAverage).toFixed(1)} (${formatNumber(
                            selectedDoctor.ratingCount ?? selectedDoctor.ratingsCount ?? 0,
                            lang
                          )})`
                        : '—'}
                    </p>
                  </div>
                </div>

                <Link to="/admin/reviews" className="block">
                  <Button variant="outline" size="sm" className="w-full">
                    {t('admin.reviewsTitle')}
                  </Button>
                </Link>
              </div>
            )}
          </Card>

          <Card className="space-y-4">
            <h2 className="text-base font-semibold text-[#172B4D] font-display">
              {t('admin.applicationPipeline')}
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {['pending', 'under_review', 'approved', 'rejected'].map((st) => (
                <div
                  key={st}
                  className="p-3 rounded-lg bg-[#F5F8FC] border border-[#E4EAF1] flex items-center justify-between gap-2"
                >
                  <StatusText status={st} />
                  <span className="text-sm font-bold text-[#172B4D] tabular-nums">
                    {formatNumber(appByStatus[st] ?? 0, lang)}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link to="/admin/applications" className="flex-1">
                <Button variant="secondary" size="sm" className="w-full whitespace-nowrap">
                  {t('nav.doctorApplications')}
                </Button>
              </Link>
              <Link to="/admin/payments" className="flex-1">
                <Button variant="outline" size="sm" className="w-full whitespace-nowrap">
                  {t('nav.payments')} ({formatNumber(unresolvedPayments, lang)})
                </Button>
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
