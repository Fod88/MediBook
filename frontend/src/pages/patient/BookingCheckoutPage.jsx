
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Banknote, CreditCard, Lock } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { appointmentService } from '../../services/appointmentService';
import { paymentService } from '../../services/paymentService';
import { PAYMENT_PROVIDERS } from '../../constants/statuses';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ErrorState, TableSkeleton } from '../../components/ui/States';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatTime,
  getEntityId,
  getLocalizedField,
} from '../../utils/formatters';

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  return `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function BookingCheckoutPage() {
  const { appointmentId } = useParams();
  const navigate = useNavigate();
  const { lang, t } = useLanguage();
  const { showToast } = useToast();

  const [provider, setProvider] = useState(PAYMENT_PROVIDERS.PAYMOB);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => createIdempotencyKey());

  useEffect(() => {
    setIdempotencyKey(createIdempotencyKey());
  }, [appointmentId, provider]);

  const { data, loading, error, refetch } = useAsync(
    () => appointmentService.getById(appointmentId),
    [appointmentId]
  );

  if (loading) return <TableSkeleton rows={4} />;

  if (error || !data?.appointment) {
    return <ErrorState message={error?.message} onRetry={refetch} />;
  }

  const apt = data.appointment;
  const aptId = getEntityId(apt);

  // Backend populates doctor.user and doctor.specialty.
  // Always extract strings before rendering them in React.
  const doctorName =
    getLocalizedField(apt.doctor?.user, 'name', lang) ||
    getLocalizedField(apt, 'doctorName', lang) ||
    t('common.unknown');

  const specialtyName =
    getLocalizedField(apt.doctor?.specialty, 'name', lang) ||
    getLocalizedField(apt, 'specialtyName', lang) ||
    '';

  const consultationFee = apt.fee ?? apt.consultationFee;

  const handleCheckout = async () => {
    if (submitting) return;

    if (!aptId) {
      showToast(t('errors.generic'), 'error');
      return;
    }

    setSubmitting(true);

    try {
      const res = await paymentService.createPayment(
        {
          appointmentId: aptId,
          provider,
        },
        idempotencyKey
      );

      if (res?.checkoutUrl) {
        window.location.assign(res.checkoutUrl);
        return;
      }

      const paymentId = getEntityId(res?.payment);

      if (!paymentId) {
        throw new Error(t('errors.generic'));
      }

      navigate(`/payment/result?paymentId=${paymentId}`);
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');

      if (err?.status >= 400 && err?.status < 500) {
        setIdempotencyKey(createIdempotencyKey());
      }

      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B4D] font-display">
          {t('patient.checkoutTitle')}
        </h1>

        <p className="text-sm text-[#667085] mt-1">
          {t('patient.checkoutSubtitle')} · {t('common.cairoTimezoneNote')}
        </p>
      </div>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#E4EAF1]">
          <div>
            <p className="text-base font-semibold text-[#172B4D] font-display">
              {doctorName}
            </p>

            <p className="text-xs text-[#1769AA] mt-0.5">
              {specialtyName}
            </p>
          </div>

          <div className="text-end tabular-nums">
            <p className="text-sm font-medium text-[#1D2939]">
              {formatDate(apt.startAt, lang)}
            </p>

            <p className="text-xs text-[#667085] font-mono-tabular">
              {formatTime(apt.startAt, lang)} – {formatTime(apt.endAt, lang)}
            </p>

            {apt.holdExpiresAt && (
              <p className="text-[11px] text-[#B45309] mt-1">
                {t('patient.holdExpiresAt')}:{' '}
                {formatDateTime(apt.holdExpiresAt, lang)}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-sm font-medium text-[#1D2939]">
            {t('patient.gatewayLabel')}
          </p>

          {[
            {
              id: PAYMENT_PROVIDERS.PAYMOB,
              label: t('patient.paymobName'),
              Icon: CreditCard,
            },
            {
              id: PAYMENT_PROVIDERS.CASH,
              label: t('patient.cashName'),
              Icon: Banknote,
            },
          ].map((option) => {
            const Icon = option.Icon;

            return (
              <label
                key={option.id}
                className={`flex items-center justify-between p-4 rounded-xl border cursor-pointer transition-colors ${
                  provider === option.id
                    ? 'border-[#1769AA] bg-[#EAF3FB]/50'
                    : 'border-[#E4EAF1] bg-white hover:bg-[#F5F8FC]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="radio"
                    name="provider"
                    value={option.id}
                    checked={provider === option.id}
                    onChange={() => setProvider(option.id)}
                    className="accent-[#1769AA]"
                  />

                  <span className="text-sm font-medium text-[#1D2939]">
                    {option.label}
                  </span>
                </div>

                <Icon
                  className="w-4 h-4 text-[#1769AA]"
                  aria-hidden="true"
                />
              </label>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-[#E4EAF1]">
          <span className="text-sm font-medium text-[#667085]">
            {t('common.consultationFee')}
          </span>

          <span className="text-xl font-bold text-[#172B4D] font-display tabular-nums">
            {formatCurrency(
              consultationFee,
              apt.currency || 'EGP',
              lang
            )}
          </span>
        </div>

        <Button
          variant="primary"
          size="lg"
          className="w-full"
          loading={submitting}
          onClick={handleCheckout}
        >
          <Lock className="w-4 h-4" aria-hidden="true" />
          <span>{t('patient.payNowBtn')}</span>
        </Button>
      </Card>
    </div>
  );
}
