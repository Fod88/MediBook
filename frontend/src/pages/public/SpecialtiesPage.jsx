import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAsync } from '../../hooks/useAsync';
import { specialtyService } from '../../services/specialtyService';
import { Card } from '../../components/ui/Card';
import { CardGridSkeleton, EmptyState, ErrorState } from '../../components/ui/States';
import { getEntityId, getLocalizedField } from '../../utils/formatters';

export function SpecialtiesPage() {
  const { lang, isRtl, t } = useLanguage();
  const DirectionalArrow = isRtl ? ArrowLeft : ArrowRight;

  const { data, loading, error, refetch } = useAsync(
    () => specialtyService.list({ activeOnly: true }),
    []
  );

  const specialties = data?.specialties || [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#172B4D] font-display">
          {t('landing.specialtiesTitle')}
        </h1>
        <p className="text-sm text-[#667085] mt-1">{t('landing.specialtiesSubtitle')}</p>
      </div>

      {loading ? (
        <CardGridSkeleton count={6} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : specialties.length === 0 ? (
        <EmptyState title={t('common.noData')} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {specialties.map((spec) => {
            const specName = getLocalizedField(spec, 'name', lang);
            return (
              <Link
                key={getEntityId(spec)}
                to={`/doctors?specialty=${encodeURIComponent(spec.name || specName)}`}
                className="block group"
              >
                <Card className="h-full hover:border-[#1769AA] transition-colors flex flex-col justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold text-[#172B4D] group-hover:text-[#1769AA] font-display">
                      {specName}
                    </h2>
                    <p className="text-sm text-[#667085] mt-2 leading-relaxed">
                      {getLocalizedField(spec, 'description', lang)}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-[#E4EAF1] flex items-center justify-end text-xs font-medium text-[#1769AA]">
                    <span className="inline-flex items-center gap-1">
                      <span>{t('landing.browseDoctors')}</span>
                      <DirectionalArrow className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
