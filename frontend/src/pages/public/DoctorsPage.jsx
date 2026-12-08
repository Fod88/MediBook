import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAsync } from '../../hooks/useAsync';
import { doctorService } from '../../services/doctorService';
import { specialtyService } from '../../services/specialtyService';
import { DoctorCard } from '../../components/booking/DoctorCard';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { CardGridSkeleton, EmptyState, ErrorState } from '../../components/ui/States';
import { getEntityId, getLocalizedField } from '../../utils/formatters';

export function DoctorsPage() {
  const { lang, t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();

  const [name, setName] = useState(searchParams.get('name') || '');
  const [specialty, setSpecialty] = useState(searchParams.get('specialty') || '');
  const [governorate, setGovernorate] = useState(searchParams.get('governorate') || '');
  const [maxFee, setMaxFee] = useState(searchParams.get('maxFee') || '');
  const [sort, setSort] = useState(searchParams.get('sort') || 'rating');
  const [page, setPage] = useState(1);

  const { data: specData } = useAsync(() => specialtyService.list({ activeOnly: true }), []);
  const { data, loading, error, refetch } = useAsync(
    () =>
      doctorService.list({
        page,
        limit: 12,
        name: name || undefined,
        specialty: specialty || undefined,
        governorate: governorate || undefined,
        maxFee: maxFee || undefined,
        sort,
      }),
    [page, name, specialty, governorate, maxFee, sort]
  );

  const specialties = specData?.specialties || [];
  const doctors = data?.doctors || [];
  const pagination = data?.pagination;

  const handleReset = () => {
    setName('');
    setSpecialty('');
    setGovernorate('');
    setMaxFee('');
    setSort('rating');
    setPage(1);
    setSearchParams({});
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#172B4D] font-display">
          {t('doctors.directoryTitle')}
        </h1>
        <p className="text-sm text-[#667085] mt-1">{t('doctors.directorySubtitle')}</p>
      </div>

      <Card padding="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div className="flex flex-col gap-1 lg:col-span-2">
            <label className="text-xs font-medium text-[#667085]">{t('common.search')}</label>
            <div className="flex items-center gap-2 px-3 bg-white border border-[#E4EAF1] rounded-lg min-h-[40px]">
              <Search className="w-4 h-4 text-[#667085] shrink-0" aria-hidden="true" />
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setPage(1);
                }}
                placeholder={t('landing.searchPlaceholder')}
                className="w-full text-sm bg-transparent focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[#667085]">{t('doctors.filterSpecialty')}</label>
            <select
              value={specialty}
              onChange={(e) => {
                setSpecialty(e.target.value);
                setPage(1);
              }}
              className="min-h-[40px] px-3 text-sm bg-white border border-[#E4EAF1] rounded-lg focus:outline-none focus:border-[#1769AA]"
            >
              <option value="">{t('common.all')}</option>
              {specialties.map((s) => {
                const specName = getLocalizedField(s, 'name', lang);
                return (
                  <option key={getEntityId(s)} value={s.name || specName}>
                    {specName}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[#667085]">{t('doctors.maxFee')}</label>
            <input
              type="number"
              min="0"
              step="50"
              value={maxFee}
              onChange={(e) => {
                setMaxFee(e.target.value);
                setPage(1);
              }}
              placeholder="700"
              className="min-h-[40px] px-3 text-sm bg-white border border-[#E4EAF1] rounded-lg tabular-nums focus:outline-none focus:border-[#1769AA]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[#667085]">{t('doctors.sortBy')}</label>
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              className="min-h-[40px] px-3 text-sm bg-white border border-[#E4EAF1] rounded-lg focus:outline-none focus:border-[#1769AA]"
            >
              <option value="rating">{t('doctors.sortRating')}</option>
              <option value="price_asc">{t('doctors.sortFeeAsc')}</option>
              <option value="price_desc">{t('doctors.sortFeeDesc')}</option>
              <option value="experience">{t('doctors.sortExperience')}</option>
              <option value="name">{t('doctors.sortName')}</option>
            </select>
          </div>

          <Button variant="outline" onClick={handleReset} className="w-full">
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            <span>{t('common.reset')}</span>
          </Button>
        </div>
      </Card>

      {loading ? (
        <CardGridSkeleton count={6} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : doctors.length === 0 ? (
        <EmptyState
          title={t('common.noData')}
          actionLabel={t('common.reset')}
          onAction={handleReset}
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {doctors.map((doctor) => (
              <DoctorCard key={getEntityId(doctor)} doctor={doctor} />
            ))}
          </div>

          {pagination && pagination.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                {t('common.back')}
              </Button>
              <span className="text-xs text-[#667085] tabular-nums">
                {page} / {pagination.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                {t('common.confirm')}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
