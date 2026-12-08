import { useEffect, useState } from 'react';
import { CreditCard } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { useConfirm } from '../../hooks/useConfirm';
import { paymentService } from '../../services/paymentService';
import {
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  RECONCILIATION_STATUSES,
} from '../../constants/statuses';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Select, Textarea } from '../../components/ui/FormFields';
import { ConfirmDialog } from '../../components/ui/Modal';
import { StatusText } from '../../components/ui/StatusText';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import {
  formatCurrency,
  formatDateTime,
  getEntityId,
  getLocalizedField,
} from '../../utils/formatters';

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `refund_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function AdminPaymentsPage() {
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedPaymentId, setSelectedPaymentId] = useState('');
  const { confirmState, askConfirm, closeConfirm } = useConfirm();

  const [reconStatus, setReconStatus] = useState(RECONCILIATION_STATUSES.UNDER_REVIEW);
  const [reconNote, setReconNote] = useState('');
  const [updatingRecon, setUpdatingRecon] = useState(false);

  const { data, loading, error, refetch } = useAsync(
    () =>
      paymentService.listReconciliation({
        status:
          statusFilter === 'all'
            ? `${RECONCILIATION_STATUSES.REFUND_REQUIRED},${RECONCILIATION_STATUSES.UNDER_REVIEW},${RECONCILIATION_STATUSES.RESOLVED}`
            : statusFilter,
      }),
    [statusFilter]
  );

  const payments = data?.payments || [];

  useEffect(() => {
    if (payments.length === 0) {
      setSelectedPaymentId('');
      return;
    }
    const exists = payments.some((p) => getEntityId(p) === selectedPaymentId);
    if (!exists) {
      setSelectedPaymentId(getEntityId(payments[0]));
    }
  }, [payments, selectedPaymentId]);

  const selectedPayment =
    payments.find((p) => getEntityId(p) === selectedPaymentId) || payments[0] || null;

  useEffect(() => {
    if (!selectedPayment) return;
    setReconStatus(
      selectedPayment.reconciliationStatus || RECONCILIATION_STATUSES.UNDER_REVIEW
    );
    setReconNote(selectedPayment.reconciliationNote || '');
  }, [selectedPayment]);

  const handleRefund = (payment) => {
    const paymentId = getEntityId(payment);
    askConfirm({
      title: t('admin.refundConfirmTitle'),
      message: t('admin.refundConfirmMessage'),
      variant: 'danger',
      requireReason: true,
      reasonLabel: t('admin.refundReasonLabel'),
      onConfirm: async (reason) => {
        try {
          await paymentService.refundPayment(paymentId, reason, createIdempotencyKey());
          showToast(t('statuses.refunded'), 'success');
          refetch();
        } catch (err) {
          showToast(err?.message || t('errors.generic'), 'error');
        }
      },
    });
  };

  const handleCollectCash = async (payment) => {
    try {
      await paymentService.collectCash(getEntityId(payment));
      showToast(t('statuses.succeeded'), 'success');
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    }
  };

  const handleSaveRecon = async (e) => {
    e.preventDefault();
    if (!selectedPayment) return;
    setUpdatingRecon(true);
    try {
      await paymentService.updateReconciliation(getEntityId(selectedPayment), {
        status: reconStatus,
        note: reconNote.trim(),
      });
      showToast(t('common.save'), 'success');
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setUpdatingRecon(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B4D] font-display">
          {t('admin.paymentsTitle')}
        </h1>
        <p className="text-sm text-[#667085] mt-1">{t('admin.paymentsSubtitle')}</p>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E4EAF1] rounded-lg w-fit">
        {[
          { id: 'all', label: t('common.all') },
          { id: RECONCILIATION_STATUSES.REFUND_REQUIRED, label: t('statuses.refund_required') },
          { id: RECONCILIATION_STATUSES.UNDER_REVIEW, label: t('statuses.under_review') },
          { id: RECONCILIATION_STATUSES.RESOLVED, label: t('statuses.resolved') },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              statusFilter === tab.id
                ? 'bg-[#EAF3FB] text-[#1769AA]'
                : 'text-[#667085] hover:text-[#1D2939]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <TableSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : payments.length === 0 ? (
        <EmptyState icon={CreditCard} title={t('common.noData')} />
      ) : (
        /* Concept A Split-Pane Reconciliation Workbench */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Queue */}
          <Card padding="p-0" className="lg:col-span-7 overflow-hidden">
            <div className="divide-y divide-[#E4EAF1]">
              {payments.map((row) => {
                const rowId = getEntityId(row);
                const isSelected = rowId === getEntityId(selectedPayment);
                const patientName =
                  getLocalizedField(row, 'patientName', lang) ||
                  getLocalizedField(row.patient, 'name', lang) ||
                  '—';
                const doctorName =
                  getLocalizedField(row, 'doctorName', lang) ||
                  getLocalizedField(row.doctor, 'name', lang) ||
                  row.appointment?.doctor?.user?.name ||
                  '';
                return (
                  <button
                    key={rowId}
                    type="button"
                    onClick={() => setSelectedPaymentId(rowId)}
                    className={`w-full text-start px-5 py-4 transition-colors flex flex-wrap items-center justify-between gap-3 cursor-pointer ${
                      isSelected ? 'bg-[#EAF3FB]' : 'bg-white hover:bg-[#F5F8FC]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular text-xs font-semibold text-[#172B4D] truncate">
                          {rowId}
                        </span>
                        <span className="text-xs text-[#667085] uppercase">{row.provider}</span>
                      </div>
                      <p className="text-sm font-medium text-[#172B4D] truncate mt-0.5">
                        {patientName}
                        {doctorName ? ` · ${doctorName}` : ''}
                      </p>
                      <p className="text-xs text-[#667085] tabular-nums mt-0.5">
                        {formatDateTime(row.createdAt, lang)}
                      </p>
                    </div>

                    <div className="text-end shrink-0 space-y-1">
                      <p className="text-sm font-bold text-[#172B4D] tabular-nums">
                        {formatCurrency(row.amount, row.currency || 'EGP', lang)}
                      </p>
                      <div className="flex items-center justify-end gap-2 text-xs">
                        <StatusText status={row.status} />
                        {row.reconciliationStatus && (
                          <>
                            <span className="text-[#CBD5E1]">·</span>
                            <StatusText status={row.reconciliationStatus} />
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Right Sticky Ledger & Reconciliation Inspector */}
          <Card className="lg:col-span-5 lg:sticky lg:top-24 space-y-5">
            {!selectedPayment ? (
              <p className="text-sm text-[#667085] py-6 text-center">{t('admin.selectRecordHint')}</p>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono-tabular text-xs font-semibold text-[#172B4D] truncate">
                      {getEntityId(selectedPayment)}
                    </p>
                    <p className="text-xs text-[#667085] uppercase mt-0.5">
                      {selectedPayment.provider}
                    </p>
                  </div>
                  <StatusText status={selectedPayment.status} />
                </div>

                <div className="p-3.5 rounded-lg bg-[#F5F8FC] border border-[#E4EAF1] space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#667085]">{t('roles.patient')}</span>
                    <span className="font-medium text-[#172B4D]">
                      {getLocalizedField(selectedPayment, 'patientName', lang) ||
                        getLocalizedField(selectedPayment.patient, 'name', lang) ||
                        '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#667085]">{t('roles.doctor')}</span>
                    <span className="font-medium text-[#172B4D]">
                      {getLocalizedField(selectedPayment, 'doctorName', lang) ||
                        getLocalizedField(selectedPayment.doctor, 'name', lang) ||
                        selectedPayment.appointment?.doctor?.user?.name ||
                        '—'}
                    </span>
                  </div>
                  {selectedPayment.appointment?.startAt && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#667085]">{t('nav.appointments')}</span>
                      <span className="font-medium text-[#1D2939] tabular-nums">
                        {formatDateTime(selectedPayment.appointment.startAt, lang)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#667085]">{t('common.consultationFee')}</span>
                    <span className="font-bold text-[#172B4D] tabular-nums">
                      {formatCurrency(
                        selectedPayment.amount,
                        selectedPayment.currency || 'EGP',
                        lang
                      )}
                    </span>
                  </div>
                  {selectedPayment.refundedAmount != null && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#667085]">{t('admin.refundedAmount')}</span>
                      <span className="font-semibold text-[#172B4D] tabular-nums">
                        {formatCurrency(
                          selectedPayment.refundedAmount,
                          selectedPayment.currency || 'EGP',
                          lang
                        )}
                      </span>
                    </div>
                  )}
                  {selectedPayment.reconciliationStatus && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#667085]">{t('admin.reconciliationStatus')}</span>
                      <StatusText status={selectedPayment.reconciliationStatus} />
                    </div>
                  )}
                </div>

                {selectedPayment.refundReason && (
                  <p className="text-xs text-[#667085] bg-[#F5F8FC] border border-[#E4EAF1] rounded-lg p-3">
                    {selectedPayment.refundReason}
                  </p>
                )}

                <form onSubmit={handleSaveRecon} className="space-y-3 pt-2 border-t border-[#E4EAF1]">
                  <Select
                    label={t('admin.reconciliationStatus')}
                    value={reconStatus}
                    onChange={(e) => setReconStatus(e.target.value)}
                  >
                    <option value={RECONCILIATION_STATUSES.REFUND_REQUIRED}>
                      {t('statuses.refund_required')}
                    </option>
                    <option value={RECONCILIATION_STATUSES.UNDER_REVIEW}>
                      {t('statuses.under_review')}
                    </option>
                    <option value={RECONCILIATION_STATUSES.RESOLVED}>
                      {t('statuses.resolved')}
                    </option>
                  </Select>
                  <Textarea
                    label={t('admin.reconciliationNote')}
                    value={reconNote}
                    onChange={(e) => setReconNote(e.target.value)}
                    rows={3}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedPayment.provider === PAYMENT_PROVIDERS.CASH &&
                        selectedPayment.status === PAYMENT_STATUSES.PENDING && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => handleCollectCash(selectedPayment)}
                          >
                            {t('patient.collectCashBtn')}
                          </Button>
                        )}
                      {(selectedPayment.status === PAYMENT_STATUSES.SUCCEEDED ||
                        selectedPayment.status === PAYMENT_STATUSES.PARTIALLY_REFUNDED) && (
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          onClick={() => handleRefund(selectedPayment)}
                        >
                          {t('admin.issueRefundBtn')}
                        </Button>
                      )}
                    </div>
                    <Button type="submit" variant="primary" size="sm" loading={updatingRecon}>
                      {t('admin.updateReconciliation')}
                    </Button>
                  </div>
                </form>
              </>
            )}
          </Card>
        </div>
      )}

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
