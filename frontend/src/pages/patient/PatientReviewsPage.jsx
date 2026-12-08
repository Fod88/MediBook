import { useState } from 'react';
import { Star } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { reviewService } from '../../services/reviewService';
import { appointmentService } from '../../services/appointmentService';
import { APPOINTMENT_STATUSES } from '../../constants/statuses';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Select, Textarea } from '../../components/ui/FormFields';
import { Modal } from '../../components/ui/Modal';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import { formatDate, formatTime, getEntityId, getLocalizedField } from '../../utils/formatters';

export function PatientReviewsPage() {
  const { lang, t } = useLanguage();
  const { showToast } = useToast();

  const { data: aptData, loading, error, refetch } = useAsync(
    () =>
      appointmentService.listPatientAppointments({
        status: APPOINTMENT_STATUSES.COMPLETED,
      }),
    []
  );

  const [submittedReviews, setSubmittedReviews] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedAptId, setSelectedAptId] = useState('');
  const [rating, setRating] = useState('5');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const completedApts = aptData?.appointments || [];

  const openReviewModal = (aptId) => {
    setSelectedAptId(aptId || getEntityId(completedApts[0]));
    setRating('5');
    setComment('');
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedAptId) return;
    setSubmitting(true);
    try {
      const res = await reviewService.createForAppointment(selectedAptId, {
        rating: Number(rating),
        comment: comment.trim() || undefined,
      });
      const apt = completedApts.find((a) => getEntityId(a) === selectedAptId);
      if (res?.review) {
        setSubmittedReviews((prev) => [
          {
            ...res.review,
            doctorName:
              res.review.doctorName ||
              getLocalizedField(apt, 'doctorName', lang) ||
              getLocalizedField(apt?.doctor, 'name', lang),
          },
          ...prev,
        ]);
      }
      showToast(t('patient.reviewSubmitted'), 'success');
      setModalOpen(false);
      setComment('');
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-[#172B4D] font-display">{t('nav.reviews')}</h1>
        {completedApts.length > 0 && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => openReviewModal(getEntityId(completedApts[0]))}
          >
            {t('patient.writeReview')}
          </Button>
        )}
      </div>

      {loading ? (
        <TableSkeleton rows={3} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : completedApts.length === 0 && submittedReviews.length === 0 ? (
        <EmptyState icon={Star} title={t('common.noData')} />
      ) : (
        <div className="space-y-6">
          {submittedReviews.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {submittedReviews.map((rev) => (
                <Card key={getEntityId(rev)} className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-[#172B4D]">
                      {getLocalizedField(rev, 'doctorName', lang)}
                    </p>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1D2939] tabular-nums">
                      <Star className="w-3.5 h-3.5 text-[#D97706] fill-[#D97706]" aria-hidden="true" />
                      {rev.rating}.0
                    </span>
                  </div>
                  {rev.comment && <p className="text-sm text-[#667085] leading-relaxed">{rev.comment}</p>}
                  <p className="text-xs text-[#667085] tabular-nums">{formatDate(rev.createdAt, lang)}</p>
                </Card>
              ))}
            </div>
          )}

          {completedApts.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {completedApts.map((apt) => {
                const aptId = getEntityId(apt);
                const alreadyReviewed = submittedReviews.some((r) => r.appointmentId === aptId) || apt.hasReview;
                return (
                  <Card key={aptId} className="flex items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-[#172B4D]">
                        {getLocalizedField(apt, 'doctorName', lang) ||
                          getLocalizedField(apt.doctor, 'name', lang)}
                      </p>
                      <p className="text-xs text-[#667085] mt-0.5 tabular-nums">
                        {formatDate(apt.startAt, lang)} · {formatTime(apt.startAt, lang)}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={alreadyReviewed}
                      onClick={() => openReviewModal(aptId)}
                    >
                      {t('patient.writeReview')}
                    </Button>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t('patient.reviewModalTitle')}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <Select
            label={t('nav.appointments')}
            value={selectedAptId}
            onChange={(e) => setSelectedAptId(e.target.value)}
            required
          >
            {completedApts.map((a) => (
              <option key={getEntityId(a)} value={getEntityId(a)}>
                {getLocalizedField(a, 'doctorName', lang) || getLocalizedField(a.doctor, 'name', lang)} ·{' '}
                {formatDate(a.startAt, lang)}
              </option>
            ))}
          </Select>
          <Select
            label={t('patient.ratingLabel')}
            value={rating}
            onChange={(e) => setRating(e.target.value)}
          >
            <option value="5">5</option>
            <option value="4">4</option>
            <option value="3">3</option>
            <option value="2">2</option>
            <option value="1">1</option>
          </Select>
          <Textarea
            label={t('patient.commentLabel')}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              {t('common.submit')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
