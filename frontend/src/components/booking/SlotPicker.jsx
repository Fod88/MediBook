import { CalendarOff, Clock } from 'lucide-react';
import { Button } from '../ui/Button';
import { useLanguage } from '../../context/LanguageContext';

export function SlotPicker({
  slots = [],
  onTimeOff = false,
  loading = false,
  selectedSlot,
  onSelectSlot,
  onOpenWaitlist,
}) {
  const { t } = useLanguage();

  if (loading) {
    return (
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 animate-pulse">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-10 rounded-lg bg-[#EAF3FB]" />
        ))}
      </div>
    );
  }

  if (onTimeOff || slots.length === 0) {
    return (
      <div className="border border-[#E4EAF1] rounded-xl p-5 bg-[#F5F8FC] text-center space-y-3">
        <div className="w-10 h-10 rounded-xl bg-white border border-[#E4EAF1] text-[#1769AA] flex items-center justify-center mx-auto">
          <CalendarOff className="w-5 h-5" aria-hidden="true" />
        </div>
        <div>
          <p className="text-sm font-semibold text-[#172B4D]">
            {onTimeOff ? t('doctors.timeOffNotice') : t('doctors.noSlotsTitle')}
          </p>
          <p className="text-xs text-[#667085] mt-1">{t('doctors.noSlotsDesc')}</p>
        </div>
        {onOpenWaitlist && (
          <Button variant="secondary" size="sm" onClick={onOpenWaitlist}>
            {t('doctors.joinWaitlistBtn')}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
        {slots.map((slot) => {
          const isSelected = selectedSlot?.startTime === slot.startTime;
          return (
            <button
              key={slot.startTime}
              type="button"
              onClick={() => onSelectSlot(slot)}
              className={`min-h-[42px] px-3 py-2 rounded-lg text-sm font-medium tabular-nums border transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                isSelected
                  ? 'bg-[#1769AA] text-white border-[#1769AA]'
                  : 'bg-white text-[#1D2939] border-[#E4EAF1] hover:border-[#1769AA] hover:text-[#1769AA]'
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{slot.startTime}</span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-[#667085]">{t('doctors.slotNotice')}</p>
    </div>
  );
}
