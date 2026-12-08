import { Star } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { useAsync } from '../../hooks/useAsync';
import { reviewService } from '../../services/reviewService';
import { doctorService } from '../../services/doctorService';
import { Card } from '../../components/ui/Card';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import { formatDate, getEntityId, getLocalizedField } from '../../utils/formatters';

export function DoctorReviewsPage() {
  const { lang, t } = useLanguage();
  const { user } = useAuth();

  const { data, loading, error, refetch } = useAsync(async () => {
    const doctorId = await doctorService.resolveMyDoctorId(user);
    if (!doctorId) {
      return { doctorId: null, reviews: [] };
    }
    const res = await reviewService.listByDoctor(doctorId);
    return { doctorId, reviews: res?.reviews || [] };
  }, [user]);

  const doctorId = data?.doctorId;
  const reviews = data?.reviews || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B4D] font-display">
          {t('doctor.reviewsTitle')}
        </h1>
        <p className="text-sm text-[#667085] mt-1">{t('doctor.reviewsSubtitle')}</p>
      </div>

      {!loading && !doctorId && (
        <Card className="border-[#FDE68A] bg-[#FFFBEB] text-sm text-[#92400E]">
          {t('doctor.doctorProfileMissing')}
        </Card>
      )}

      {loading ? (
        <TableSkeleton rows={3} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : reviews.length === 0 ? (
        <EmptyState icon={Star} title={t('common.noData')} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {reviews.map((rev) => (
            <Card key={getEntityId(rev)} className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-[#172B4D]">
                  {getLocalizedField(rev, 'patientName', lang) ||
                    getLocalizedField(rev.patient, 'name', lang)}
                </p>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1D2939] tabular-nums">
                  <Star className="w-3.5 h-3.5 text-[#D97706] fill-[#D97706]" aria-hidden="true" />
                  {rev.rating}.0
                </span>
              </div>
              <p className="text-sm text-[#667085] leading-relaxed">{rev.comment}</p>
              <p className="text-xs text-[#667085] tabular-nums">{formatDate(rev.createdAt, lang)}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
