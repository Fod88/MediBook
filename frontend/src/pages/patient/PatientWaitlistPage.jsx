import { useState } from 'react';
import { ListChecks } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { useConfirm } from '../../hooks/useConfirm';
import { waitlistService } from '../../services/waitlistService';
import { APPOINTMENT_STATUSES, WAITLIST_STATUSES } from '../../constants/statuses';
import { Button } from '../../components/ui/Button';
import { DataTable } from '../../components/ui/DataTable';
import { ConfirmDialog } from '../../components/ui/Modal';
import { StatusText } from '../../components/ui/StatusText';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import {
  formatDate,
  formatDateTime,
  formatTime,
  getEntityId,
  getLocalizedField,
} from '../../utils/formatters';

export function PatientWaitlistPage() {
  const navigate = useNavigate();
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const { confirmState, askConfirm, closeConfirm } = useConfirm();
  const [claimingId, setClaimingId] = useState(null);

  const { data, loading, error, refetch } = useAsync(
    () => waitlistService.listMyWaitlist(),
    []
  );

  const entries = data?.entries || [];

  const handleLeave = (entry) => {
    const entryId = getEntityId(entry);
    askConfirm({
      title: t('patient.leaveWaitlist'),
      message: t('patient.leaveWaitlistConfirm'),
      variant: 'danger',
      onConfirm: async () => {
        try {
          await waitlistService.leave(entryId);
          showToast(t('statuses.cancelled'), 'success');
          refetch();
        } catch (err) {
          showToast(err?.message || t('errors.generic'), 'error');
        }
      },
    });
  };

  const handleClaim = async (entry) => {
    const entryId = getEntityId(entry);
    setClaimingId(entryId);
    try {
      const res = await waitlistService.claim(entryId);
      const apt = res?.appointment;
      const aptId = getEntityId(apt);
      showToast(t('statuses.claimed'), 'success');
      if (aptId) {
        if (apt.status === APPOINTMENT_STATUSES.PENDING_PAYMENT) {
          navigate(`/patient/checkout/${aptId}`);
        } else {
          navigate(`/appointments/${aptId}`);
        }
        return;
      }
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.conflict'), 'error');
      refetch();
    } finally {
      setClaimingId(null);
    }
  };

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
      key: 'slot',
      label: t('common.time'),
      render: (row) => (
        <div className="tabular-nums">
          <p>{formatDate(row.slotStart, lang)}</p>
          <p className="text-xs text-[#667085] font-mono-tabular">
            {formatTime(row.slotStart, lang)} – {formatTime(row.slotEnd, lang)}
          </p>
        </div>
      ),
    },
    {
      key: 'offerExpiresAt',
      label: t('common.notes'),
      render: (row) => (
        <span className="text-xs text-[#667085] tabular-nums">
          {row.offerExpiresAt ? formatDateTime(row.offerExpiresAt, lang) : '—'}
        </span>
      ),
    },
    {
      key: 'status',
      label: t('common.status'),
      render: (row) => <StatusText status={row.status} />,
    },
    {
      key: 'actions',
      label: t('common.actions'),
      align: 'end',
      render: (row) => {
        const rowId = getEntityId(row);
        return (
          <div className="flex items-center justify-end gap-2">
            {row.status === WAITLIST_STATUSES.OFFERED && (
              <Button
                variant="primary"
                size="sm"
                loading={claimingId === rowId}
                onClick={() => handleClaim(row)}
              >
                {t('patient.claimOffer')}
              </Button>
            )}
            {(row.status === WAITLIST_STATUSES.WAITING ||
              row.status === WAITLIST_STATUSES.OFFERED) && (
              <Button variant="ghost" size="sm" onClick={() => handleLeave(row)}>
                {t('patient.leaveWaitlist')}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B4D] font-display">
          {t('patient.waitlistTitle')}
        </h1>
        <p className="text-sm text-[#667085] mt-1">
          {t('patient.waitlistSubtitle')} · {t('common.cairoTimezoneNote')}
        </p>
      </div>

      {loading ? (
        <TableSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={entries}
          emptyComponent={<EmptyState icon={ListChecks} title={t('common.noData')} />}
        />
      )}

      <ConfirmDialog
        isOpen={confirmState.isOpen}
        onClose={closeConfirm}
        onConfirm={confirmState.onConfirm}
        title={confirmState.title}
        message={confirmState.message}
        variant={confirmState.variant}
      />
    </div>
  );
}
