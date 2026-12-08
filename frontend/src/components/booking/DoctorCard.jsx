import { Link } from 'react-router-dom';
import { MapPin, Star } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { useLanguage } from '../../context/LanguageContext';
import { formatCurrency, formatNumber, getEntityId, getLocalizedField } from '../../utils/formatters';

export function DoctorCard({ doctor }) {
  const { lang, t } = useLanguage();
  const doctorId = getEntityId(doctor);
  const name = getLocalizedField(doctor, 'name', lang);
  const specialty = getLocalizedField(doctor, 'specialty', lang);
  const address = getLocalizedField(doctor, 'clinicAddress', lang);
  const experience = doctor.experienceYears ?? doctor.yearsOfExperience ?? 0;

  return (
    <Card className="flex flex-col justify-between gap-4 hover:border-[#C5D8EB] transition-colors">
      <div className="space-y-3">
        <div className="flex items-start gap-3.5">
          <Avatar src={doctor.avatarUrl} name={name} size="lg" />
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold text-[#172B4D] font-display truncate">
              {name}
            </h3>
            <p className="text-sm font-medium text-[#1769AA] mt-0.5 truncate">{specialty}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#667085] mt-1.5 tabular-nums">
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

        {address && (
          <div className="flex items-start gap-2 text-xs text-[#667085] pt-1">
            <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#667085]" aria-hidden="true" />
            <span className="line-clamp-2">{address}</span>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#E4EAF1]">
        <div>
          <span className="block text-xs text-[#667085]">{t('common.consultationFee')}</span>
          <span className="text-base font-semibold text-[#172B4D] tabular-nums">
            {formatCurrency(doctor.consultationFee, doctor.currency || 'EGP', lang)}
          </span>
        </div>
        <Link to={`/doctors/${doctorId}`}>
          <Button variant="primary" size="sm">
            {t('doctors.bookSlot')}
          </Button>
        </Link>
      </div>
    </Card>
  );
}
