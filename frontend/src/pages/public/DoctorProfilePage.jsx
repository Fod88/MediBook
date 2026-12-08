import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, MapPin, Star } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { doctorService } from '../../services/doctorService';
import { appointmentService } from '../../services/appointmentService';
import { waitlistService } from '../../services/waitlistService';
import { DAYS_OF_WEEK } from '../../constants/statuses';
import { USER_ROLES } from '../../constants/roles';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/FormFields';
import { Modal } from '../../components/ui/Modal';
import { ErrorState, TableSkeleton } from '../../components/ui/States';
import { SlotPicker } from '../../components/booking/SlotPicker';
import {
  formatCurrency,
  formatDate,
  formatNumber,
  getEntityId,
  getLocalizedField,
} from '../../utils/formatters';

function getTomorrowIsoDate() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().split('T')[0];
}

function buildScheduleWindowsForDate(availabilities, timeOffs, dateStr) {
  const targetDate = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(targetDate.getTime())) return { slots: [], onTimeOff: false };

  const dayStartMs = new Date(`${dateStr}T00:00:00`).getTime();
  const dayEndMs = new Date(`${dateStr}T23:59:59`).getTime();

  const onTimeOff = (timeOffs || []).some((t) => {
    if (t.isActive === false) return false;
    const s = new Date(t.startAt || t.startDate).getTime();
    const e = new Date(t.endAt || t.endDate).getTime();
    return s <= dayEndMs && e >= dayStartMs;
  });

  if (onTimeOff) return { slots: [], onTimeOff: true };

  const dayOfWeek = targetDate.getDay();
  const matching = (availabilities || []).filter(
    (a) => Number(a.dayOfWeek) === dayOfWeek && a.isActive !== false
  );

  const windows = [];
  for (const block of matching) {
    const [sh, sm] = String(block.startTime || '09:00').split(':').map(Number);
    const [eh, em] = String(block.endTime || '17:00').split(':').map(Number);
    let cursor = sh * 60 + sm;
    const endMins = eh * 60 + em;
    const step = Number(block.slotDurationMinutes || 30);

    while (cursor + step <= endMins) {
      const hh = String(Math.floor(cursor / 60)).padStart(2, '0');
      const mm = String(cursor % 60).padStart(2, '0');
      const endCursor = cursor + step;
      const ehh = String(Math.floor(endCursor / 60)).padStart(2, '0');
      const emm = String(endCursor % 60).padStart(2, '0');
      const startTime = `${hh}:${mm}`;
      const endTime = `${ehh}:${emm}`;
      windows.push({
        startTime,
        endTime,
        startAt: new Date(`${dateStr}T${startTime}:00`).toISOString(),
        endAt: new Date(`${dateStr}T${endTime}:00`).toISOString(),
      });
      cursor += step;
    }
  }
  return { slots: windows, onTimeOff: false };
}

export function DoctorProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { lang, t } = useLanguage();
  const { isAuthenticated, hasRole } = useAuth();
  const { showToast } = useToast();

  const [selectedDate, setSelectedDate] = useState(getTomorrowIsoDate);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [bookingLoading, setBookingLoading] = useState(false);

  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [waitlistTime, setWaitlistTime] = useState('10:00');
  const [waitlistLoading, setWaitlistLoading] = useState(false);
  const [conflictMsg, setConflictMsg] = useState('');

  const { data: docData, loading, error, refetch } = useAsync(
    () => doctorService.getById(id),
    [id]
  );
  const {
    data: avlData,
    loading: avlLoading,
    refetch: refetchAvailability,
  } = useAsync(() => doctorService.getAvailability(id), [id]);
  const { data: toffData, refetch: refetchTimeOff } = useAsync(
    () => doctorService.getTimeOff(id),
    [id]
  );
  const { data: revData } = useAsync(() => doctorService.getReviews(id), [id]);

  const availabilities = avlData?.availabilities || [];
  const timeOffs = toffData?.timeOffs || [];
  const reviews = revData?.reviews || [];

  const { slots, onTimeOff } = useMemo(
    () => buildScheduleWindowsForDate(availabilities, timeOffs, selectedDate),
    [availabilities, timeOffs, selectedDate]
  );

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <TableSkeleton rows={6} />
      </div>
    );
  }

  if (error || !docData?.doctor) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-10">
        <ErrorState message={error?.message} onRetry={refetch} />
      </div>
    );
  }

  const doctor = docData.doctor;
  const doctorId = getEntityId(doctor);
  const name = getLocalizedField(doctor, 'name', lang);
  const specialty = getLocalizedField(doctor, 'specialty', lang);
  const bio = getLocalizedField(doctor, 'bio', lang);
  const clinicAddress = getLocalizedField(doctor, 'clinicAddress', lang);
  const experience = doctor.experienceYears ?? doctor.yearsOfExperience ?? 0;

  const handleBook = async () => {
    if (!isAuthenticated) {
      navigate('/login', { state: { from: { pathname: `/doctors/${id}` } } });
      return;
    }
    if (!hasRole(USER_ROLES.PATIENT)) {
      showToast(t('errors.forbidden'), 'error');
      return;
    }
    if (!selectedSlot) return;

    setConflictMsg('');
    setBookingLoading(true);
    try {
      const res = await appointmentService.create({
        doctorId,
        startAt: selectedSlot.startAt,
      });
      const aptId = getEntityId(res.appointment);
      navigate(`/patient/checkout/${aptId}`);
    } catch (err) {
      if (err?.status === 409) {
        const msg = t('errors.conflict');
        setConflictMsg(msg);
        showToast(msg, 'error');
        setWaitlistTime(selectedSlot.startTime);
        setWaitlistOpen(true);
        setSelectedSlot(null);
        refetchAvailability();
        refetchTimeOff();
      } else {
        showToast(err?.message || t('errors.generic'), 'error');
      }
    } finally {
      setBookingLoading(false);
    }
  };

  const handleJoinWaitlist = async (e) => {
    e.preventDefault();
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    setWaitlistLoading(true);
    try {
      const slotStartDate = new Date(`${selectedDate}T${waitlistTime}:00`);
      const slotEndDate = new Date(slotStartDate.getTime() + 30 * 60 * 1000);
      await waitlistService.join({
        doctorId,
        slotStart: slotStartDate.toISOString(),
        slotEnd: slotEndDate.toISOString(),
      });
      showToast(t('doctors.waitlistJoined'), 'success');
      setWaitlistOpen(false);
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setWaitlistLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-6">
          <Card className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <Avatar src={doctor.avatarUrl} name={name} size="xl" />
              <div className="space-y-1.5 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-bold text-[#172B4D] font-display">{name}</h1>
                  {doctor.isVerified && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D]">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      {t('common.verified')}
                    </span>
                  )}
                </div>
                <p className="text-base font-medium text-[#1769AA]">{specialty}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#667085] tabular-nums">
                  {doctor.ratingAverage != null && (
                    <>
                      <span className="inline-flex items-center gap-1 text-[#1D2939] font-medium">
                        <Star className="w-3.5 h-3.5 text-[#D97706] fill-[#D97706]" aria-hidden="true" />
                        {Number(doctor.ratingAverage).toFixed(1)}
                      </span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span>
                    {formatNumber(doctor.ratingCount || 0, lang)} {t('common.reviewsCount')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatNumber(experience, lang)} {t('common.yearsExp')}
                  </span>
                </div>
              </div>
            </div>

            {bio && (
              <div className="border-t border-[#E4EAF1] pt-4 space-y-3">
                <h2 className="text-sm font-semibold text-[#172B4D]">{t('doctors.aboutDoctor')}</h2>
                <p className="text-sm text-[#667085] leading-relaxed">{bio}</p>
              </div>
            )}

            {clinicAddress && (
              <div className="border-t border-[#E4EAF1] pt-4 flex items-start gap-2.5 text-sm text-[#1D2939]">
                <MapPin className="w-4 h-4 text-[#1769AA] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-xs font-medium text-[#667085]">{t('doctors.clinicLocation')}</p>
                  <p className="mt-0.5">{clinicAddress}</p>
                </div>
              </div>
            )}
          </Card>

          <Card className="space-y-4">
            <h2 className="text-base font-semibold text-[#172B4D] font-display">
              {t('doctors.weeklySchedule')}
            </h2>
            {availabilities.length === 0 ? (
              <p className="text-sm text-[#667085]">{t('common.noData')}</p>
            ) : (
              <div className="divide-y divide-[#E4EAF1]">
                {availabilities.map((a) => {
                  const dayObj = DAYS_OF_WEEK.find((d) => d.value === Number(a.dayOfWeek));
                  return (
                    <div key={getEntityId(a)} className="py-2.5 flex items-center justify-between text-sm">
                      <span className="font-medium text-[#1D2939]">
                        {dayObj ? t(`days.${dayObj.key}`) : a.dayOfWeek}
                      </span>
                      <span className="text-[#667085] font-mono-tabular">
                        {a.startTime} – {a.endTime}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="space-y-4">
            <h2 className="text-base font-semibold text-[#172B4D] font-display">
              {t('doctors.reviewsTitle')}
            </h2>
            {reviews.length === 0 ? (
              <p className="text-sm text-[#667085]">{t('common.noData')}</p>
            ) : (
              <div className="divide-y divide-[#E4EAF1]">
                {reviews.map((rev) => (
                  <div key={getEntityId(rev)} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-[#667085]">
                      <span className="font-semibold text-[#1D2939]">
                        {rev.patientName || rev.patient?.name || t('roles.patient')}
                      </span>
                      <span className="tabular-nums">{formatDate(rev.createdAt, lang)}</span>
                    </div>
                    <div className="flex items-center gap-1 text-xs font-medium text-[#1D2939] tabular-nums">
                      <Star className="w-3.5 h-3.5 text-[#D97706] fill-[#D97706]" aria-hidden="true" />
                      <span>{rev.rating}.0</span>
                    </div>
                    {rev.comment && <p className="text-sm text-[#667085] leading-relaxed">{rev.comment}</p>}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="lg:col-span-5 lg:sticky lg:top-24">
          <Card className="space-y-5">
            <div className="flex items-center justify-between pb-4 border-b border-[#E4EAF1]">
              <div>
                <p className="text-xs text-[#667085]">{t('common.consultationFee')}</p>
                <p className="text-xl font-bold text-[#172B4D] font-display tabular-nums">
                  {formatCurrency(doctor.consultationFee, doctor.currency || 'EGP', lang)}
                </p>
              </div>
              <span className="text-xs text-[#667085]">{t('common.cairoTimezoneNote')}</span>
            </div>

            <Input
              type="date"
              label={t('doctors.selectDate')}
              value={selectedDate}
              min={new Date().toISOString().split('T')[0]}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setSelectedSlot(null);
              }}
            />

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium text-[#1D2939]">
                  {t('doctors.availableSlots')}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedSlot?.startTime) setWaitlistTime(selectedSlot.startTime);
                    setWaitlistOpen(true);
                  }}
                  className="text-xs font-medium text-[#1769AA] hover:underline cursor-pointer"
                >
                  {t('doctors.joinWaitlistBtn')}
                </button>
              </div>

              <SlotPicker
                slots={slots}
                onTimeOff={onTimeOff}
                loading={avlLoading}
                selectedSlot={selectedSlot}
                onSelectSlot={(slot) => {
                  setConflictMsg('');
                  setSelectedSlot(slot);
                }}
                onOpenWaitlist={() => setWaitlistOpen(true)}
              />
            </div>

            {conflictMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#991B1B]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{conflictMsg}</span>
              </div>
            )}

            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!selectedSlot}
              loading={bookingLoading}
              onClick={handleBook}
            >
              {t('doctors.proceedBooking')}
            </Button>
          </Card>
        </div>
      </div>

      <Modal
        isOpen={waitlistOpen}
        onClose={() => setWaitlistOpen(false)}
        title={t('doctors.joinWaitlistBtn')}
      >
        <form onSubmit={handleJoinWaitlist} className="space-y-4">
          <Input
            type="date"
            label={t('doctors.selectDate')}
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            required
          />
          <Input
            type="time"
            label={t('doctors.waitlistTimeLabel')}
            value={waitlistTime}
            onChange={(e) => setWaitlistTime(e.target.value)}
            required
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setWaitlistOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" loading={waitlistLoading}>
              {t('common.submit')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
