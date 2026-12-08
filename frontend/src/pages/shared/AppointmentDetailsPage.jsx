import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Banknote, MessageSquare, Star } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { useConfirm } from '../../hooks/useConfirm';
import { appointmentService } from '../../services/appointmentService';
import { paymentService } from '../../services/paymentService';
import { reviewService } from '../../services/reviewService';
import { messagingService } from '../../services/messagingService';
import { doctorService } from '../../services/doctorService';
import {
  APPOINTMENT_STATUSES,
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
} from '../../constants/statuses';
import { hasRole, USER_ROLES } from '../../constants/roles';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Select, Textarea } from '../../components/ui/FormFields';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { StatusText } from '../../components/ui/StatusText';
import { ErrorState, TableSkeleton } from '../../components/ui/States';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatTime,
  getEntityId,
  getLocalizedField,
} from '../../utils/formatters';


function safeText(value, lang = 'ar') {
  if (value == null) return '';

  if (typeof value === 'string' || typeof value === 'number') {
    return String(value);
  }

  if (typeof value === 'object') {
    const localized =
      lang === 'ar'
        ? value.nameAr ?? value.name ?? value.nameEn
        : value.nameEn ?? value.name ?? value.nameAr;

    if (localized !== undefined && localized !== value) {
      return safeText(localized, lang);
    }
  }

  return '';
}

export function AppointmentDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { lang, t } = useLanguage();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { confirmState, askConfirm, closeConfirm } = useConfirm();

  const [collectingCash, setCollectingCash] = useState(false);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [rating, setRating] = useState('5');
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const { data, loading, error, refetch } = useAsync(
    () => appointmentService.getById(id),
    [id]
  );

  if (loading) return <TableSkeleton rows={5} />;
  if (error || !data?.appointment) return <ErrorState message={error?.message} onRetry={refetch} />;

  const { appointment: apt, payment } = data;
  const aptId = getEntityId(apt);
  const paymentId = getEntityId(payment);

  const isPatient = hasRole(user, USER_ROLES.PATIENT);
  const isDoctor = hasRole(user, USER_ROLES.DOCTOR);
  const isAdmin = hasRole(user, USER_ROLES.ADMIN);

  const handleCancel = () => {
    askConfirm({
      title: t('patient.cancelConfirmTitle'),
      message: t('patient.cancelConfirmMessage'),
      variant: 'danger',
      requireReason: true,
      reasonLabel: t('patient.cancelReasonLabel'),
      onConfirm: async (reason) => {
        try {
          await appointmentService.cancel(aptId, reason);
          showToast(t('statuses.cancelled'), 'success');
          refetch();
        } catch (err) {
          showToast(err?.message || t('errors.generic'), 'error');
        }
      },
    });
  };

  const handleCollectCash = async () => {
    if (!paymentId) return;
    setCollectingCash(true);
    try {
      await paymentService.collectCash(paymentId);
      showToast(t('statuses.succeeded'), 'success');
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setCollectingCash(false);
    }
  };

  const handleOpenChat = async () => {
    try {
      let useDoctorPayload = false;
      if (isDoctor) {
        const myDocId = await doctorService.resolveMyDoctorId(user);
        const aptDocId =
          typeof apt.doctorId === 'string'
            ? apt.doctorId
            : getEntityId(apt.doctor) || apt.doctorId;
        if (myDocId && aptDocId && myDocId === aptDocId) {
          useDoctorPayload = true;
        } else if (!isPatient) {
          useDoctorPayload = true;
        }
      }

      if (useDoctorPayload) {
        const targetPatientId =
          typeof apt.patientId === 'string' ? apt.patientId : getEntityId(apt.patient);
        await messagingService.startConversation({ patientId: targetPatientId });
        navigate('/doctor/messages');
      } else {
        const targetDoctorId =
          typeof apt.doctorId === 'string' ? apt.doctorId : getEntityId(apt.doctor);
        await messagingService.startConversation({ doctorId: targetDoctorId });
        navigate('/patient/messages');
      }
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    }
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    setSubmittingReview(true);
    try {
      await reviewService.createForAppointment(aptId, {
        rating: Number(rating),
        comment: comment.trim() || undefined,
      });
      showToast(t('patient.reviewSubmitted'), 'success');
      setReviewModalOpen(false);
      setComment('');
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const canCollectCash =
    (isDoctor || isAdmin) &&
    payment &&
    payment.provider === PAYMENT_PROVIDERS.CASH &&
    payment.status === PAYMENT_STATUSES.PENDING;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#172B4D] font-display">
            {t('nav.appointments')} · <span className="font-mono-tabular text-base">#{aptId}</span>
          </h1>
          <p className="text-xs text-[#667085] mt-1">{t('common.cairoTimezoneNote')}</p>
        </div>
        <StatusText status={apt.status} />
      </div>

      <Card className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-[#E4EAF1]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-[#E4EAF1]">
            <div>
              <p className="text-xs text-[#667085]">{t('roles.doctor')}</p>

              <p className="text-base font-semibold text-[#172B4D] mt-0.5">
                {safeText(getLocalizedField(apt, 'doctorName', lang), lang) ||
                  safeText(apt.doctor?.user?.name, lang) ||
                  t('common.unknown')}
              </p>

              <p className="text-xs text-[#1769AA]">
                {safeText(getLocalizedField(apt, 'specialty', lang), lang) ||
                  safeText(apt.doctor?.specialty?.name, lang)}
              </p>
            </div>

            <div>
              <p className="text-xs text-[#667085]">{t('roles.patient')}</p>

              <p className="text-base font-semibold text-[#172B4D] mt-0.5">
                {safeText(getLocalizedField(apt, 'patientName', lang), lang) ||
                  safeText(apt.patient?.name, lang) ||
                  t('common.unknown')}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <p className="text-xs text-[#667085]">{t('common.date')}</p>
            <p className="font-medium mt-0.5 tabular-nums">{formatDate(apt.startAt, lang)}</p>
          </div>
          <div>
            <p className="text-xs text-[#667085]">{t('common.time')}</p>
            <p className="font-medium mt-0.5 font-mono-tabular">
              {formatTime(apt.startAt, lang)} – {formatTime(apt.endAt, lang)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#667085]">{t('common.consultationFee')}</p>
            <p className="font-semibold text-[#172B4D] mt-0.5 tabular-nums">
              {formatCurrency(apt.fee ?? apt.consultationFee, apt.currency || 'EGP', lang)}
            </p>
          </div>
        </div>

        {apt.status === APPOINTMENT_STATUSES.PENDING_PAYMENT && apt.holdExpiresAt && (
          <div className="text-xs text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2 tabular-nums">
            {t('patient.holdExpiresAt')}: {formatDateTime(apt.holdExpiresAt, lang)}
          </div>
        )}

        {apt.cancellationReason && (
          <div className="pt-3 border-t border-[#E4EAF1]">
            <p className="text-xs text-[#667085]">{t('patient.cancelReasonLabel')}</p>
            <p className="text-sm text-[#1D2939] mt-1">{apt.cancellationReason}</p>
          </div>
        )}

        {payment && (
          <div className="bg-[#F5F8FC] border border-[#E4EAF1] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <div>
              <p className="text-xs text-[#667085]">{t('patient.gatewayLabel')}</p>
              <p className="font-medium uppercase mt-0.5">{payment.provider}</p>
            </div>
            <div className="flex items-center gap-3">
              <StatusText status={payment.status} />
              {canCollectCash && (
                <Button
                  variant="primary"
                  size="sm"
                  loading={collectingCash}
                  onClick={handleCollectCash}
                >
                  <Banknote className="w-4 h-4" aria-hidden="true" />
                  <span>{t('patient.collectCashBtn')}</span>
                </Button>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E4EAF1]">
          <Button variant="outline" size="sm" onClick={() => navigate(-1)}>
            {t('common.back')}
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {(isPatient || isDoctor) && (
              <Button variant="secondary" size="sm" onClick={handleOpenChat}>
                <MessageSquare className="w-4 h-4" aria-hidden="true" />
                <span>{t('patient.messageDoctor')}</span>
              </Button>
            )}
            {isPatient && apt.status === APPOINTMENT_STATUSES.PENDING_PAYMENT && (
              <Link to={`/patient/checkout/${aptId}`}>
                <Button variant="primary" size="sm">
                  {t('patient.payNow')}
                </Button>
              </Link>
            )}
            {isPatient && apt.status === APPOINTMENT_STATUSES.COMPLETED && !apt.hasReview && (
              <Button variant="primary" size="sm" onClick={() => setReviewModalOpen(true)}>
                <Star className="w-4 h-4" aria-hidden="true" />
                <span>{t('patient.writeReview')}</span>
              </Button>
            )}
            {(apt.status === APPOINTMENT_STATUSES.CONFIRMED ||
              apt.status === APPOINTMENT_STATUSES.PENDING_PAYMENT ||
              apt.status === APPOINTMENT_STATUSES.PENDING) && (
              <Button variant="danger" size="sm" onClick={handleCancel}>
                {t('patient.cancelAppointment')}
              </Button>
            )}
          </div>
        </div>
      </Card>

      <Modal
        isOpen={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        title={t('patient.reviewModalTitle')}
      >
        <form onSubmit={handleSubmitReview} className="space-y-4">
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
            <Button variant="outline" onClick={() => setReviewModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" loading={submittingReview}>
              {t('common.submit')}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={confirmState.isOpen}
        onClose={closeConfirm}
        onConfirm={confirmState.onConfirm}
        title={confirmState.title}
        message={confirmState.message}
        variant={confirmState.variant}
        requireReason={confirmState.requireReason}
        reasonLabel={confirmState.reasonLabel}
      />
    </div>
  );
}
