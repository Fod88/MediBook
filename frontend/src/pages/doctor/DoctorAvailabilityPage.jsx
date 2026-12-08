import { useState } from 'react';
import { CalendarClock, Plus } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { availabilityService } from '../../services/availabilityService';
import { doctorService } from '../../services/doctorService';
import { DAYS_OF_WEEK } from '../../constants/statuses';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DataTable } from '../../components/ui/DataTable';
import { Input, Select } from '../../components/ui/FormFields';
import { StatusText } from '../../components/ui/StatusText';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import { getEntityId } from '../../utils/formatters';

export function DoctorAvailabilityPage() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [dayOfWeek, setDayOfWeek] = useState('0');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('14:00');
  const [slotDurationMinutes, setSlotDurationMinutes] = useState('30');
  const [creating, setCreating] = useState(false);

  const { data, loading, error, refetch } = useAsync(async () => {
    const doctorId = await doctorService.resolveMyDoctorId(user);
    if (!doctorId) {
      return { doctorId: null, availabilities: [] };
    }
    const res = await availabilityService.listByDoctor(doctorId);
    return { doctorId, availabilities: res?.availabilities || [] };
  }, [user]);

  const doctorId = data?.doctorId;
  const availabilities = data?.availabilities || [];

  const handleCreate = async (e) => {
    e.preventDefault();
    if (startTime >= endTime) {
      showToast(t('errors.generic'), 'error');
      return;
    }
    setCreating(true);
    try {
      await availabilityService.createSlot({
        dayOfWeek: Number(dayOfWeek),
        startTime,
        endTime,
        slotDurationMinutes: Number(slotDurationMinutes),
      });
      showToast(t('common.save'), 'success');
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (slot) => {
    const slotId = getEntityId(slot);
    try {
      await availabilityService.toggleStatus(slotId, !slot.isActive);
      showToast(t('common.save'), 'success');
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    }
  };

  const columns = [
    {
      key: 'day',
      label: t('doctor.dayLabel'),
      render: (row) => {
        const dayObj = DAYS_OF_WEEK.find((d) => d.value === row.dayOfWeek);
        return <span className="font-medium">{dayObj ? t(`days.${dayObj.key}`) : row.dayOfWeek}</span>;
      },
    },
    {
      key: 'hours',
      label: t('common.time'),
      render: (row) => (
        <span className="font-mono-tabular">
          {row.startTime} – {row.endTime}
        </span>
      ),
    },
    {
      key: 'duration',
      label: t('doctor.slotDuration'),
      render: (row) => <span className="tabular-nums">{row.slotDurationMinutes} min</span>,
    },
    {
      key: 'status',
      label: t('common.status'),
      render: (row) => <StatusText status={row.isActive ? 'active' : 'inactive'} />,
    },
    {
      key: 'actions',
      label: t('common.actions'),
      align: 'end',
      render: (row) => (
        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => handleToggle(row)}>
            {row.isActive ? t('statuses.inactive') : t('statuses.active')}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B4D] font-display">
          {t('doctor.availabilityTitle')}
        </h1>
        <p className="text-sm text-[#667085] mt-1">
          {t('doctor.availabilitySubtitle')} · {t('common.cairoTimezoneNote')}
        </p>
      </div>

      {!loading && !doctorId && (
        <Card className="border-[#FDE68A] bg-[#FFFBEB] text-sm text-[#92400E]">
          {t('doctor.doctorProfileMissing')}
        </Card>
      )}

      <Card>
        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
          <Select
            label={t('doctor.dayLabel')}
            value={dayOfWeek}
            onChange={(e) => setDayOfWeek(e.target.value)}
          >
            {DAYS_OF_WEEK.map((d) => (
              <option key={d.value} value={d.value}>
                {t(`days.${d.key}`)}
              </option>
            ))}
          </Select>
          <Input
            type="time"
            label={t('doctor.startTime')}
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            required
          />
          <Input
            type="time"
            label={t('doctor.endTime')}
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            required
          />
          <Select
            label={t('doctor.slotDuration')}
            value={slotDurationMinutes}
            onChange={(e) => setSlotDurationMinutes(e.target.value)}
          >
            <option value="15">15</option>
            <option value="20">20</option>
            <option value="30">30</option>
            <option value="45">45</option>
            <option value="60">60</option>
          </Select>
          <Button type="submit" variant="primary" loading={creating} disabled={!doctorId} className="w-full">
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{t('doctor.addSlotBtn')}</span>
          </Button>
        </form>
      </Card>

      {loading ? (
        <TableSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={availabilities}
          emptyComponent={<EmptyState icon={CalendarClock} title={t('common.noData')} />}
        />
      )}
    </div>
  );
}
