import apiClient, { ApiError, extractData, extractPagination, isMockMode } from './apiClient';
import { generateId, mockDb } from './mockStore';
import { APPOINTMENT_STATUSES, PAYMENT_STATUSES, RECONCILIATION_STATUSES } from '../constants/statuses';
import { storage } from '../utils/storage';
import { getUserId } from '../constants/roles';

function normalizePayment(raw) {
  if (!raw || typeof raw !== 'object') return raw;
  const id = raw.id || raw._id || raw.paymentId || '';
  const patientName =
    raw.patientName ||
    raw.patient?.name ||
    '';
  const doctorName =
    raw.doctorName ||
    raw.doctor?.name ||
    raw.appointment?.doctor?.user?.name ||
    '';
  return {
    ...raw,
    ...(id ? { id, paymentId: raw.paymentId || id } : {}),
    ...(patientName ? { patientName } : {}),
    ...(doctorName ? { doctorName } : {}),
  };
}

/**
 * Payment Service
 * Verified backend routes:
 * POST  /payments (Patient only, requires Idempotency-Key header, body: { appointmentId, provider })
 * GET   /payments/:id
 * GET   /patient/payments
 * POST  /payments/:id/retry (requires new Idempotency-Key header, NO body)
 * POST  /payments/:id/refund (Admin only, requires Idempotency-Key header, optional { reason })
 * PATCH /payments/:id/collect-cash (Doctor or Admin, NO body)
 * GET   /admin/payments/reconciliation (Admin only)
 * PATCH /admin/payments/:id/reconciliation (Admin only, { status, note })
 */
export const paymentService = {
  async createPayment({ appointmentId, provider }, idempotencyKey) {
    if (!idempotencyKey) {
      throw new ApiError({ status: 400, code: 'MISSING_IDEMPOTENCY_KEY', message: 'Idempotency-Key is required' });
    }
    if (isMockMode()) {
      const apt = mockDb.appointments.find((a) => (a.id || a._id) === appointmentId);
      if (!apt) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Appointment not found' });

      let payment = mockDb.payments.find((p) => p.appointmentId === appointmentId);
      if (!payment) {
        payment = {
          id: generateId('pay'),
          appointmentId,
          patientId: apt.patientId,
          patientName: apt.patientName,
          doctorName: apt.doctorName,
          provider,
          amount: apt.fee,
          currency: apt.currency || 'EGP',
          status: PAYMENT_STATUSES.PENDING,
          checkoutStatus: provider === 'cash' ? 'cash_pending' : 'checkout_created',
          refundStatus: null,
          reconciliationStatus: RECONCILIATION_STATUSES.UNDER_REVIEW,
          createdAt: new Date().toISOString(),
        };
        mockDb.payments.unshift(payment);
      }
      return {
        payment: normalizePayment(payment),
        checkoutUrl: null,
      };
    }

    const res = await apiClient.post(
      '/payments',
      { appointmentId, provider },
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    const data = extractData(res, res);
    const rawPayment = data?.payment || data;
    return {
      payment: normalizePayment(rawPayment),
      checkoutUrl: data?.checkoutUrl || res?.checkoutUrl || rawPayment?.checkoutUrl || null,
    };
  },

  async getById(paymentId) {
    if (isMockMode()) {
      const payment = mockDb.payments.find((p) => (p.id || p._id) === paymentId);
      if (!payment) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Payment not found' });
      const appointment = mockDb.appointments.find((a) => (a.id || a._id) === payment.appointmentId) || null;
      return { payment: normalizePayment(payment), appointment };
    }
    const res = await apiClient.get(`/payments/${paymentId}`);
    const data = extractData(res, res);
    return {
      payment: normalizePayment(data?.payment || data),
      appointment: data?.appointment || null,
    };
  },

  async listPatientPayments(params = {}) {
    if (isMockMode()) {
      const uid = getUserId(storage.getUser());
      const items = mockDb.payments.filter((p) => !uid || p.patientId === uid);
      return { payments: items.map(normalizePayment), pagination: { total: items.length, page: 1, limit: 20 } };
    }
    const res = await apiClient.get('/patient/payments', { params });
    const data = extractData(res, []);
    const list = Array.isArray(data) ? data : data?.payments || [];
    return { payments: list.map(normalizePayment), pagination: extractPagination(res) };
  },

  async retryPayment(paymentId, idempotencyKey) {
    if (!idempotencyKey) {
      throw new ApiError({ status: 400, code: 'MISSING_IDEMPOTENCY_KEY', message: 'Idempotency-Key is required' });
    }
    if (isMockMode()) {
      const payment = mockDb.payments.find((p) => (p.id || p._id) === paymentId);
      if (!payment) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Payment not found' });
      payment.status = PAYMENT_STATUSES.PENDING;
      return { payment: normalizePayment(payment), checkoutUrl: null };
    }
    const res = await apiClient.post(`/payments/${paymentId}/retry`, undefined, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
    const data = extractData(res, res);
    const rawPayment = data?.payment || data;
    return {
      payment: normalizePayment(rawPayment),
      checkoutUrl: data?.checkoutUrl || res?.checkoutUrl || rawPayment?.checkoutUrl || null,
    };
  },

  async collectCash(paymentId) {
    if (isMockMode()) {
      const payment = mockDb.payments.find((p) => (p.id || p._id) === paymentId);
      if (!payment) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Payment not found' });
      payment.status = PAYMENT_STATUSES.SUCCEEDED;
      payment.checkoutStatus = 'collected';
      const apt = mockDb.appointments.find((a) => (a.id || a._id) === payment.appointmentId);
      if (apt) apt.status = APPOINTMENT_STATUSES.CONFIRMED;
      return { payment: normalizePayment(payment) };
    }
    const res = await apiClient.patch(`/payments/${paymentId}/collect-cash`);
    const data = extractData(res, res);
    return { payment: normalizePayment(data?.payment || data) };
  },

  async refundPayment(paymentId, reason, idempotencyKey) {
    if (!idempotencyKey) {
      throw new ApiError({ status: 400, code: 'MISSING_IDEMPOTENCY_KEY', message: 'Idempotency-Key is required' });
    }
    if (isMockMode()) {
      const payment = mockDb.payments.find((p) => (p.id || p._id) === paymentId);
      if (!payment) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Payment not found' });
      payment.status = PAYMENT_STATUSES.REFUNDED;
      payment.refundStatus = 'refunded';
      payment.reconciliationStatus = RECONCILIATION_STATUSES.RESOLVED;
      return { payment: normalizePayment(payment) };
    }
    const body = reason ? { reason } : {};
    const res = await apiClient.post(`/payments/${paymentId}/refund`, body, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
    const data = extractData(res, res);
    return { payment: normalizePayment(data?.payment || data) };
  },

  async listReconciliation(params = {}) {
    if (isMockMode()) {
      let items = [...mockDb.payments];
      if (params.status && params.status !== 'all') {
        const statuses = String(params.status).split(',').map((s) => s.trim());
        items = items.filter((p) => statuses.includes(p.reconciliationStatus));
      }
      return { payments: items.map(normalizePayment), pagination: { total: items.length, page: 1, limit: 20 } };
    }
    const res = await apiClient.get('/admin/payments/reconciliation', { params });
    const data = extractData(res, []);
    const list = Array.isArray(data) ? data : data?.payments || [];
    return { payments: list.map(normalizePayment), pagination: extractPagination(res) };
  },

  async updateReconciliation(paymentId, { status, note }) {
    const body = { status, ...(note ? { note } : {}) };
    if (isMockMode()) {
      const payment = mockDb.payments.find((p) => (p.id || p._id) === paymentId);
      if (payment) {
        payment.reconciliationStatus = status;
        payment.reconciliationNote = note || '';
      }
      return { payment: normalizePayment(payment) };
    }
    const res = await apiClient.patch(`/admin/payments/${paymentId}/reconciliation`, body);
    const data = extractData(res, res);
    return { payment: normalizePayment(data?.payment || data) };
  },
};
