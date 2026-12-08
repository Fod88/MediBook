import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Search, Stethoscope } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { useAsync } from '../../hooks/useAsync';
import { specialtyService } from '../../services/specialtyService';
import { doctorService } from '../../services/doctorService';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DoctorCard } from '../../components/booking/DoctorCard';
import { CardGridSkeleton } from '../../components/ui/States';
import { getEntityId, getLocalizedField } from '../../utils/formatters';

export function LandingPage() {
  const { lang, isRtl, t } = useLanguage();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [heroImgError, setHeroImgError] = useState(false);

  const { data: specData, loading: specLoading } = useAsync(
    () => specialtyService.list({ activeOnly: true }),
    []
  );
  const { data: docData, loading: docLoading } = useAsync(
    () => doctorService.list({ sort: 'rating', limit: 3 }),
    []
  );

  const specialties = specData?.specialties || [];
  const doctors = (docData?.doctors || []).slice(0, 3);
  const DirectionalArrow = isRtl ? ArrowLeft : ArrowRight;

  const handleSearch = (e) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (search.trim()) params.set('name', search.trim());
    if (specialty) params.set('specialty', specialty);
    navigate(`/doctors?${params.toString()}`);
  };

  return (
    <div className="space-y-16">
      <section className="bg-white border-b border-[#E4EAF1]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <p className="text-xs font-semibold text-[#1769AA] tracking-wide">
                {t('landing.kicker')}
              </p>
              <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold text-[#172B4D] font-display leading-tight [text-wrap:balance]">
                {t('landing.heroTitle')}
              </h1>
              <p className="text-base text-[#667085] leading-relaxed max-w-2xl">
                {t('landing.heroSubtitle')}
              </p>

              <form
                onSubmit={handleSearch}
                className="bg-[#F5F8FC] border border-[#E4EAF1] rounded-xl p-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
              >
                <div className="flex items-center gap-2.5 flex-1 px-3 bg-white rounded-lg border border-[#E4EAF1] min-h-[44px]">
                  <Search className="w-4 h-4 text-[#667085] shrink-0" aria-hidden="true" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('landing.searchPlaceholder')}
                    className="w-full text-sm bg-transparent text-[#1D2939] placeholder-[#667085] focus:outline-none"
                  />
                </div>
                <select
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  className="min-h-[44px] px-3 text-sm bg-white border border-[#E4EAF1] rounded-lg text-[#1D2939] focus:outline-none focus:border-[#1769AA]"
                  aria-label={t('landing.specialtyLabel')}
                >
                  <option value="">{t('landing.specialtyLabel')}</option>
                  {specialties.map((s) => {
                    const specName = getLocalizedField(s, 'name', lang);
                    return (
                      <option key={getEntityId(s)} value={s.name || specName}>
                        {specName}
                      </option>
                    );
                  })}
                </select>
                <Button type="submit" variant="primary" size="lg">
                  {t('landing.searchBtn')}
                </Button>
              </form>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                {!isAuthenticated && (
                  <Link
                    to="/register"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#172B4D] hover:text-[#1769AA] hover:underline"
                  >
                    <span>{t('landing.patientRegisterCta')}</span>
                    <DirectionalArrow className="w-4 h-4" aria-hidden="true" />
                  </Link>
                )}
                <Link
                  to="/doctor/application"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1769AA] hover:underline"
                >
                  <span>{t('landing.doctorPortalCta')}</span>
                  <DirectionalArrow className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="h-64 sm:h-80 lg:h-full rounded-xl overflow-hidden border border-[#E4EAF1] bg-[#EAF3FB]">
                {!heroImgError ? (
                  <img
                    src="/src/assets/images/hero_medibook_clinic_1796404815534.jpg"
                    alt={t('brand')}
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-[#1769AA]">
                    <Stethoscope className="w-10 h-10 mb-3" />
                    <p className="text-base font-semibold font-display">{t('brand')}</p>
                    <p className="text-xs text-[#667085] mt-1">{t('tagline')}</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E4EAF1] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#E4EAF1] bg-[#F5F8FC]">
            {[
              { label: t('landing.metrics.specialistsLabel'), value: t('landing.metrics.specialistsValue') },
              { label: t('landing.metrics.bookingLabel'), value: t('landing.metrics.bookingValue') },
              { label: t('landing.metrics.paymentsLabel'), value: t('landing.metrics.paymentsValue') },
              { label: t('landing.metrics.careLabel'), value: t('landing.metrics.careValue') },
            ].map((item) => (
              <div key={item.label} className="p-4 sm:p-5">
                <p className="text-xs text-[#667085]">{item.label}</p>
                <p className="text-lg font-semibold text-[#172B4D] font-display mt-1 tabular-nums">
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-[#172B4D] font-display">
              {t('landing.specialtiesTitle')}
            </h2>
            <p className="text-sm text-[#667085] mt-1">{t('landing.specialtiesSubtitle')}</p>
          </div>
          <Link
            to="/specialties"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1769AA] hover:underline shrink-0"
          >
            <span>{t('landing.viewAllSpecialties')}</span>
            <DirectionalArrow className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        {specLoading ? (
          <CardGridSkeleton count={3} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {specialties.slice(0, 6).map((spec) => {
              const specName = getLocalizedField(spec, 'name', lang);
              return (
                <Link
                  key={getEntityId(spec)}
                  to={`/doctors?specialty=${encodeURIComponent(spec.name || specName)}`}
                  className="block group"
                >
                  <Card className="h-full hover:border-[#1769AA] transition-colors flex flex-col justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-[#172B4D] group-hover:text-[#1769AA] transition-colors font-display">
                        {specName}
                      </h3>
                      <p className="text-sm text-[#667085] mt-2 line-clamp-2">
                        {getLocalizedField(spec, 'description', lang)}
                      </p>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-[#172B4D] font-display">
              {t('landing.featuredDoctorsTitle')}
            </h2>
            <p className="text-sm text-[#667085] mt-1">{t('landing.featuredDoctorsSubtitle')}</p>
          </div>
          <Link
            to="/doctors"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1769AA] hover:underline shrink-0"
          >
            <span>{t('landing.viewAllDoctors')}</span>
            <DirectionalArrow className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        {docLoading ? (
          <CardGridSkeleton count={3} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {doctors.map((doctor) => (
              <DoctorCard key={getEntityId(doctor)} doctor={doctor} />
            ))}
          </div>
        )}
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white border border-[#E4EAF1] rounded-xl p-6 sm:p-8 space-y-6">
          <h2 className="text-xl sm:text-2xl font-bold text-[#172B4D] font-display [text-wrap:balance]">
            {t('landing.workflowTitle')}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
            {(t('landing.workflowSteps') || []).map((step) => (
              <div key={step.num} className="space-y-2 border-t border-[#E4EAF1] pt-4">
                <p className="text-xs font-semibold text-[#1769AA] font-mono-tabular">{step.num}</p>
                <h3 className="text-base font-semibold text-[#172B4D] font-display">{step.title}</h3>
                <p className="text-sm text-[#667085] leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
