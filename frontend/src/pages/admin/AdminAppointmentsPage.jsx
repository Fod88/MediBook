import { Calendar } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/States';

export function AdminAppointmentsPage() {
  const { t } = useLanguage();

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-2xl font-bold text-[#172B4D] font-display">
            {t('nav.appointments')}
          </h1>
          <span className="text-xs font-medium text-[#1769AA]">
            {t('common.comingSoonBadge')}
          </span>
        </div>
        <p className="text-sm text-[#667085] mt-1">{t('admin.comingSoonDesc')}</p>
      </div>

      <Card>
        <EmptyState
          icon={Calendar}
          title={t('admin.appointmentsComingSoonTitle')}
          description={t('common.unavailableFeature')}
        />
      </Card>
    </div>
  );
}
