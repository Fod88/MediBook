import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { appointmentService } from '../../services/appointmentService';
import { APPOINTMENT_STATUSES } from '../../constants/statuses';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/FormFields';
import { StatusText } from '../../components/ui/StatusText';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import {
  formatCurrency,
  formatDate,
  formatTime,
  getEntityId,
  getLocalizedField,
} from '../../utils/formatters';

export function DoctorAppointmentsPage() {
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const [statusFilter, setStatusFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [updatingId, setUpdatingId] = useState(null);

  const hasFullRange = Boolean(fromDate && toDate);
  const hasPartialRange = Boolean(fromDate || toDate) && !hasFullRange;

  const { data, loading, error, refetch } = useAsync(
    () => {
      const params = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      if (hasFullRange) {
        params.from = fromDate;
        params.to = toDate;
      }
      return appointmentService.listDoctorAppointments(params);
    },
    [statusFilter, fromDate, toDate]
  );

  const appointments = data?.appointments || [];

  useEffect(() => {
    if (appointments.length === 0) {
      setSelectedId('');
      return;
    }
    const exists = appointments.some((a) => getEntityId(a) === selectedId);
    if (!exists) {
      setSelectedId(getEntityId(appointments[0]));
    }
  }, [appointments, selectedId]);

  const handleStatusUpdate = async (id, nextStatus) => {
    setUpdatingId(id);
    try {
      await appointmentService.updateDoctorStatus(id, nextStatus);
      showToast(t(`statuses.${nextStatus}`), 'success');
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const resetFilters = () => {
    setStatusFilter('all');
    setFromDate('');
    setToDate('');
  };

  const selectedApt =
    appointments.find((a) => getEntityId(a) === selectedId) || appointments[0] || null;
  const selectedEndPassed = selectedApt?.endAt ? new Date(selectedApt.endAt) <= new Date() : false;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B4D] font-display">
          {t('doctor.appointmentsTitle')}
        </h1>
        <p className="text-sm text-[#667085] mt-1">
          {t('doctor.appointmentsSubtitle')} · {t('common.cairoTimezoneNote')}
        </p>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E4EAF1] rounded-lg w-fit">
          {[
            { id: 'all', label: t('common.all') },
            { id: APPOINTMENT_STATUSES.CONFIRMED, label: t('statuses.confirmed') },
            { id: APPOINTMENT_STATUSES.COMPLETED, label: t('statuses.completed') },
            { id: APPOINTMENT_STATUSES.NO_SHOW, label: t('statuses.no_show') },
            { id: APPOINTMENT_STATUSES.CANCELLED, label: t('statuses.cancelled') },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#EAF3FB] text-[#1769AA]'
                  : 'text-[#667085] hover:text-[#1D2939]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-40">
            <Input
              label={t('doctor.fromDate')}
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div className="w-40">
            <Input
              label={t('doctor.toDate')}
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
          {(statusFilter !== 'all' || fromDate || toDate) && (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              {t('common.reset')}
            </Button>
          )}
        </div>
      </div>

      {hasPartialRange && (
        <p className="text-xs text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2">
          {t('doctor.dateRangeRequiredHint')}
        </p>
      )}

      {loading ? (
        <TableSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : appointments.length === 0 ? (
        <EmptyState icon={Calendar} title={t('common.noData')} />
      ) : (
        /* Concept A Split-Pane Workbench */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Queue */}
          <Card padding="p-0" className="lg:col-span-7 overflow-hidden">
            <div className="divide-y divide-[#E4EAF1]">
              {appointments.map((apt) => {
                const aptId = getEntityId(apt);
                const isSelected = aptId === getEntityId(selectedApt);
                const patientName =
                  getLocalizedField(apt, 'patientName', lang) ||
                  getLocalizedField(apt.patient, 'name', lang) ||
                  t('roles.patient');
                return (
                  <button
                    key={aptId}
                    type="button"
                    onClick={() => setSelectedId(aptId)}
                    className={`w-full text-start px-5 py-4 transition-colors flex flex-wrap items-center justify-between gap-3 cursor-pointer ${
                      isSelected ? 'bg-[#EAF3FB]' : 'bg-white hover:bg-[#F5F8FC]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#172B4D] truncate">{patientName}</p>
                      <p className="text-xs text-[#667085] tabular-nums mt-0.5">
                        {formatDate(apt.startAt, lang)} ·{' '}
                        <span className="font-mono-tabular">
                          {formatTime(apt.startAt, lang)} – {formatTime(apt.endAt, lang)}
                        </span>
                      </p>
                    </div>
                    <StatusText status={apt.status} />
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Right Sticky Inspector */}
          <Card className="lg:col-span-5 lg:sticky lg:top-24 space-y-4">
            {!selectedApt ? (
              <p className="text-sm text-[#667085] py-6 text-center">
                {t('doctor.selectAppointmentHint')}
              </p>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-[#172B4D] font-display truncate">
                      {getLocalizedField(selectedApt, 'patientName', lang) ||
                        getLocalizedField(selectedApt.patient, 'name', lang) ||
                        t('roles.patient')}
                    </h2>
                    {selectedApt.patient?.email && (
                      <p className="text-xs text-[#667085] mt-0.5">{selectedApt.patient.email}</p>
                    )}
                  </div>
                  <StatusText status={selectedApt.status} />
                </div>

                <div className="p-3.5 rounded-lg bg-[#F5F8FC] border border-[#E4EAF1] space-y-2 text-sm">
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
                  {selectedApt.patient?.phone && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#667085]">{t('auth.phone')}</span>
                      <span className="font-mono-tabular text-xs text-[#1D2939]">
                        {selectedApt.patient.phone}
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

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#E4EAF1]">
                  {selectedApt.status === APPOINTMENT_STATUSES.CONFIRMED && (
                    <>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={!selectedEndPassed}
                        loading={updatingId === getEntityId(selectedApt)}
                        onClick={() =>
                          handleStatusUpdate(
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
                        loading={updatingId === getEntityId(selectedApt)}
                        onClick={() =>
                          handleStatusUpdate(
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
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
