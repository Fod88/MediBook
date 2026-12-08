import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { paymentService } from '../../services/paymentService';
import { PAYMENT_STATUSES } from '../../constants/statuses';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { StatusText } from '../../components/ui/StatusText';
import { formatCurrency } from '../../utils/formatters';

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `retry_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function PaymentResultPage() {
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const paymentId = searchParams.get('paymentId') || searchParams.get('id');

  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [retryIdempotencyKey, setRetryIdempotencyKey] = useState(() => createIdempotencyKey());
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const verifyPayment = useCallback(async () => {
    if (!paymentId) {
      setLoading(false);
      setErrorMsg(t('errors.notFound'));
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await paymentService.getById(paymentId);
      setResult(res);
    } catch (err) {
      setErrorMsg(err?.message || t('errors.generic'));
    } finally {
      setLoading(false);
    }
  }, [paymentId, t]);

  useEffect(() => {
    verifyPayment();
  }, [verifyPayment]);

  const handleRetryPayment = async () => {
    if (!paymentId || retrying) return;
    setRetrying(true);
    try {
      const res = await paymentService.retryPayment(paymentId, retryIdempotencyKey);
      setRetryIdempotencyKey(createIdempotencyKey());
      if (res?.checkoutUrl) {
        window.location.assign(res.checkoutUrl);
        return;
      }
      if (res?.payment) {
        setResult((prev) => ({ ...prev, payment: res.payment }));
      } else {
        await verifyPayment();
      }
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
      if (err?.status && err.status >= 400 && err.status < 500) {
        setRetryIdempotencyKey(createIdempotencyKey());
      }
    } finally {
      setRetrying(false);
    }
  };

  const payment = result?.payment;
  const status = payment?.status || '';
  const isSuccess = status === PAYMENT_STATUSES.SUCCEEDED;
  const isPending = status === PAYMENT_STATUSES.PENDING;
  const isCancelled = status === PAYMENT_STATUSES.CANCELLED;
  const isRefunded =
    status === PAYMENT_STATUSES.REFUNDED ||
    status === PAYMENT_STATUSES.PARTIALLY_REFUNDED ||
    status === PAYMENT_STATUSES.REFUND_PENDING;
  const canRetry = status === PAYMENT_STATUSES.FAILED || status === PAYMENT_STATUSES.CANCELLED;

  let title = t('patient.paymentFailedTitle');
  let desc = t('patient.paymentFailedDesc');
  let Icon = XCircle;
  let iconClass = 'text-[#B91C1C]';

  if (isSuccess) {
    title = t('patient.paymentSuccessTitle');
    desc = t('patient.paymentSuccessDesc');
    Icon = CheckCircle2;
    iconClass = 'text-[#15803D]';
  } else if (isPending) {
    title = t('patient.paymentPendingTitle');
    desc = t('patient.paymentPendingDesc');
    Icon = Clock;
    iconClass = 'text-[#1769AA]';
  } else if (isRefunded) {
    title = t('patient.paymentRefundedTitle');
    desc = t('patient.paymentRefundedDesc');
    Icon = RotateCcw;
    iconClass = 'text-[#1769AA]';
  } else if (isCancelled) {
    title = t('patient.paymentCancelledTitle');
    desc = t('patient.paymentCancelledDesc');
    Icon = XCircle;
    iconClass = 'text-[#667085]';
  }

  return (
    <div className="max-w-lg mx-auto py-6">
      <Card className="text-center space-y-5" padding="p-6 sm:p-8">
        <h1 className="text-lg font-semibold text-[#172B4D] font-display">
          {t('patient.paymentResultTitle')}
        </h1>

        {loading ? (
          <div className="py-8 space-y-3">
            <RefreshCw className="w-8 h-8 text-[#1769AA] animate-spin mx-auto" />
            <p className="text-sm text-[#667085]">{t('patient.paymentChecking')}</p>
          </div>
        ) : errorMsg ? (
          <div className="space-y-4">
            <XCircle className="w-10 h-10 text-[#B91C1C] mx-auto" />
            <p className="text-sm text-[#B91C1C]">{errorMsg}</p>
            <Button variant="outline" onClick={verifyPayment}>
              {t('common.retry')}
            </Button>
          </div>
        ) : (
          <div className="space-y-5">
            <Icon className={`w-12 h-12 mx-auto ${iconClass}`} aria-hidden="true" />
            <div>
              <h2 className="text-xl font-bold text-[#172B4D] font-display">{title}</h2>
              <p className="text-sm text-[#667085] mt-1.5">{desc}</p>
            </div>

            {payment && (
              <div className="bg-[#F5F8FC] border border-[#E4EAF1] rounded-xl p-4 text-start space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-[#667085]">{t('common.status')}</span>
                  <StatusText status={payment.status} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#667085]">{t('patient.gatewayLabel')}</span>
                  <span className="font-medium uppercase">{payment.provider}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#667085]">{t('common.consultationFee')}</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(payment.amount, payment.currency || 'EGP', lang)}
                  </span>
                </div>
                {payment.checkoutStatus && (
                  <div className="flex items-center justify-between">
                    <span className="text-[#667085]">Checkout</span>
                    <span className="text-xs font-mono-tabular text-[#1D2939]">
                      {payment.checkoutStatus}
                    </span>
                  </div>
                )}
                {payment.refundStatus && (
                  <div className="flex items-center justify-between">
                    <span className="text-[#667085]">Refund</span>
                    <span className="text-xs font-mono-tabular text-[#1D2939]">
                      {payment.refundStatus}
                    </span>
                  </div>
                )}
                {payment.reconciliationStatus && (
                  <div className="flex items-center justify-between">
                    <span className="text-[#667085]">{t('admin.reconciliationStatus')}</span>
                    <StatusText status={payment.reconciliationStatus} />
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {canRetry && (
                <Button
                  variant="primary"
                  size="sm"
                  loading={retrying}
                  onClick={handleRetryPayment}
                >
                  {t('patient.retryPaymentBtn')}
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={verifyPayment}>
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>{t('patient.recheckStatusBtn')}</span>
              </Button>
              <Link to="/patient/appointments">
                <Button variant={canRetry ? 'secondary' : 'primary'} size="sm">
                  {t('nav.appointments')}
                </Button>
              </Link>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
