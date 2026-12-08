import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Calendar } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { useConfirm } from '../../hooks/useConfirm';
import { appointmentService } from '../../services/appointmentService';
import { APPOINTMENT_STATUSES } from '../../constants/statuses';
import { Button } from '../../components/ui/Button';
import { DataTable } from '../../components/ui/DataTable';
import { ConfirmDialog } from '../../components/ui/Modal';
import { StatusText } from '../../components/ui/StatusText';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatTime,
  getEntityId,
  getLocalizedField,
} from '../../utils/formatters';

export function PatientAppointmentsPage() {
  const navigate = useNavigate();
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const [statusFilter, setStatusFilter] = useState('all');
  const { confirmState, askConfirm, closeConfirm } = useConfirm();

  const { data, loading, error, refetch } = useAsync(
    () =>
      appointmentService.listPatientAppointments(
        statusFilter !== 'all' ? { status: statusFilter } : {}
      ),
    [statusFilter]
  );

  const appointments = data?.appointments || [];

  const handleCancel = (apt) => {
    const aptId = getEntityId(apt);
    askConfirm({
      title: t('patient.cancelConfirmTitle'),
      message: t('patient.cancelConfirmMessage'),
      variant: 'danger',
      requireReason: true,
      reasonLabel: t('patient.cancelReasonLabel'),
      onConfirm: async (reason) => {
        try {
          await appointmentService.cancel(aptId, reason);
          showToast(t('statuses.cancelled'), 'success');
          refetch();
        } catch (err) {
          showToast(err?.message || t('errors.generic'), 'error');
        }
      },
    });
  };

  const tabs = [
    { id: 'all', label: t('common.all') },
    { id: APPOINTMENT_STATUSES.PENDING_PAYMENT, label: t('statuses.pending_payment') },
    { id: APPOINTMENT_STATUSES.CONFIRMED, label: t('statuses.confirmed') },
    { id: APPOINTMENT_STATUSES.COMPLETED, label: t('statuses.completed') },
    { id: APPOINTMENT_STATUSES.CANCELLED, label: t('statuses.cancelled') },
  ];

  const columns = [
    {
      key: 'doctor',
      label: t('roles.doctor'),
      render: (row) => (
        <div>
          <p className="font-medium text-[#172B4D]">
            {getLocalizedField(row, 'doctorName', lang) ||
              getLocalizedField(row.doctor, 'name', lang)}
          </p>
          <p className="text-xs text-[#667085]">
            {getLocalizedField(row, 'specialty', lang) ||
              getLocalizedField(row.doctor, 'specialty', lang)}
          </p>
        </div>
      ),
    },
    {
      key: 'date',
      label: t('common.date'),
      render: (row) => (
        <div className="tabular-nums">
          <p>{formatDate(row.startAt, lang)}</p>
          <p className="text-xs text-[#667085] font-mono-tabular">
            {formatTime(row.startAt, lang)} – {formatTime(row.endAt, lang)}
          </p>
        </div>
      ),
    },
    {
      key: 'fee',
      label: t('common.consultationFee'),
      render: (row) => (
        <span className="font-medium tabular-nums">
          {formatCurrency(
            row.fee ?? row.consultationFee,
            row.currency || 'EGP',
            lang
          )}
        </span>
      ),
    },
    {
      key: 'status',
      label: t('common.status'),
      render: (row) => (
        <div className="space-y-1">
          <StatusText status={row.status} />
          {row.status === APPOINTMENT_STATUSES.PENDING_PAYMENT && row.holdExpiresAt && (
            <p className="text-[11px] text-[#B45309] tabular-nums">
              {t('patient.holdExpiresAt')}: {formatDateTime(row.holdExpiresAt, lang)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      label: t('common.actions'),
      align: 'end',
      render: (row) => {
        const rowId = getEntityId(row);
        return (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Link to={`/appointments/${rowId}`}>
              <Button variant="outline" size="sm">
                {t('common.viewDetails')}
              </Button>
            </Link>
            {row.status === APPOINTMENT_STATUSES.PENDING_PAYMENT && (
              <Link to={`/patient/checkout/${rowId}`}>
                <Button variant="primary" size="sm">
                  {t('patient.payNow')}
                </Button>
              </Link>
            )}
            {(row.status === APPOINTMENT_STATUSES.CONFIRMED ||
              row.status === APPOINTMENT_STATUSES.PENDING_PAYMENT ||
              row.status === APPOINTMENT_STATUSES.PENDING) && (
              <Button variant="ghost" size="sm" onClick={() => handleCancel(row)}>
                {t('patient.cancelAppointment')}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#172B4D] font-display">
            {t('patient.appointmentsTitle')}
          </h1>
          <p className="text-sm text-[#667085] mt-1">
            {t('patient.appointmentsSubtitle')} · {t('common.cairoTimezoneNote')}
          </p>
        </div>
        <Link to="/doctors">
          <Button variant="primary" size="sm">
            {t('patient.findDoctorAction')}
          </Button>
        </Link>
      </div>

      {/* Interactive Segmented Filter Bar */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E4EAF1] rounded-lg w-fit">
        {tabs.map((tab) => (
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

      {loading ? (
        <TableSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={appointments}
          emptyComponent={
            <EmptyState
              icon={Calendar}
              title={t('common.noData')}
              actionLabel={t('patient.findDoctorAction')}
              onAction={() => navigate('/doctors')}
            />
          }
        />
      )}

      <ConfirmDialog
        isOpen={confirmState.isOpen}
        onClose={closeConfirm}
        onConfirm={confirmState.onConfirm}
        title={confirmState.title}
        message={confirmState.message}
        variant={confirmState.variant}
        requireReason={confirmState.requireReason}
        reasonLabel={confirmState.reasonLabel}
      />
    </div>
  );
}
