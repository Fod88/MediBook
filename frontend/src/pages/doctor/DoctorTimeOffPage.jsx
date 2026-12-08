import { useState } from 'react';
import { CalendarOff, Plus, Trash2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { useConfirm } from '../../hooks/useConfirm';
import { timeOffService } from '../../services/timeOffService';
import { doctorService } from '../../services/doctorService';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DataTable } from '../../components/ui/DataTable';
import { Input } from '../../components/ui/FormFields';
import { ConfirmDialog } from '../../components/ui/Modal';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import { formatDateTime, getEntityId } from '../../utils/formatters';

export function DoctorTimeOffPage() {
  const { lang, t } = useLanguage();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { confirmState, askConfirm, closeConfirm } = useConfirm();

  const [startAtLocal, setStartAtLocal] = useState('');
  const [endAtLocal, setEndAtLocal] = useState('');
  const [reason, setReason] = useState('');
  const [creating, setCreating] = useState(false);

  const { data, loading, error, refetch } = useAsync(async () => {
    const doctorId = await doctorService.resolveMyDoctorId(user);
    if (!doctorId) {
      return { doctorId: null, timeOffs: [] };
    }
    const res = await timeOffService.listByDoctor(doctorId);
    return { doctorId, timeOffs: res?.timeOffs || [] };
  }, [user]);

  const doctorId = data?.doctorId;
  const timeOffs = data?.timeOffs || [];

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!startAtLocal || !endAtLocal) {
      showToast(t('errors.generic'), 'error');
      return;
    }
    const startDateObj = new Date(startAtLocal);
    const endDateObj = new Date(endAtLocal);
    if (
      Number.isNaN(startDateObj.getTime()) ||
      Number.isNaN(endDateObj.getTime()) ||
      startDateObj >= endDateObj
    ) {
      showToast(t('errors.generic'), 'error');
      return;
    }
    setCreating(true);
    try {
      await timeOffService.createTimeOff({
        startAt: startDateObj.toISOString(),
        endAt: endDateObj.toISOString(),
        reason: reason.trim(),
      });
      showToast(t('common.save'), 'success');
      setStartAtLocal('');
      setEndAtLocal('');
      setReason('');
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = (item) => {
    const itemId = getEntityId(item);
    askConfirm({
      title: t('common.delete'),
      message: t('doctor.removeTimeOffConfirm'),
      variant: 'danger',
      onConfirm: async () => {
        try {
          await timeOffService.deleteTimeOff(itemId);
          refetch();
        } catch (err) {
          showToast(err?.message || t('errors.generic'), 'error');
        }
      },
    });
  };

  const columns = [
    {
      key: 'startAt',
      label: t('doctor.startAtLabel'),
      render: (row) => <span className="tabular-nums">{formatDateTime(row.startAt, lang)}</span>,
    },
    {
      key: 'endAt',
      label: t('doctor.endAtLabel'),
      render: (row) => <span className="tabular-nums">{formatDateTime(row.endAt, lang)}</span>,
    },
    {
      key: 'reason',
      label: t('doctor.reasonLabel'),
      render: (row) => <span>{row.reason || '—'}</span>,
    },
    {
      key: 'actions',
      label: t('common.actions'),
      align: 'end',
      render: (row) => (
        <Button variant="ghost" size="sm" onClick={() => handleDelete(row)} aria-label={t('common.delete')}>
          <Trash2 className="w-4 h-4 text-[#B91C1C]" />
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B4D] font-display">
          {t('doctor.timeOffTitle')}
        </h1>
        <p className="text-sm text-[#667085] mt-1">
          {t('doctor.timeOffSubtitle')} · {t('common.cairoTimezoneNote')}
        </p>
      </div>

      {!loading && !doctorId && (
        <Card className="border-[#FDE68A] bg-[#FFFBEB] text-sm text-[#92400E]">
          {t('doctor.doctorProfileMissing')}
        </Card>
      )}

      <Card>
        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <Input
            type="datetime-local"
            label={t('doctor.startAtLabel')}
            value={startAtLocal}
            onChange={(e) => setStartAtLocal(e.target.value)}
            required
          />
          <Input
            type="datetime-local"
            label={t('doctor.endAtLabel')}
            value={endAtLocal}
            min={startAtLocal}
            onChange={(e) => setEndAtLocal(e.target.value)}
            required
          />
          <Input
            label={t('doctor.reasonLabel')}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <Button type="submit" variant="primary" loading={creating} disabled={!doctorId} className="w-full">
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{t('doctor.addTimeOffBtn')}</span>
          </Button>
        </form>
      </Card>

      {loading ? (
        <TableSkeleton rows={3} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={timeOffs}
          emptyComponent={<EmptyState icon={CalendarOff} title={t('common.noData')} />}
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
