import apiClient, { extractData, extractPagination, isMockMode } from './apiClient';
import { mockDb } from './mockStore';
import { DOCTOR_APPLICATION_STATUSES, PAYMENT_STATUSES } from '../constants/statuses';

function normalizeStatusCounts(byStatus) {
  const counts = {
    pending: 0,
    under_review: 0,
    approved: 0,
    rejected: 0,
  };
  if (!byStatus) return counts;

  if (Array.isArray(byStatus)) {
    for (const item of byStatus) {
      const key = item?.status || item?._id;
      if (key && key in counts) {
        counts[key] = Number(item.count ?? item.total ?? 0);
      }
    }
    return counts;
  }

  if (typeof byStatus === 'object') {
    for (const key of Object.keys(byStatus)) {
      counts[key] = Number(byStatus[key] || 0);
    }
  }
  return counts;
}

function normalizeConfirmedRevenue(confirmedRevenue, fallbackCurrency = null) {
  if (!confirmedRevenue) return [];

  if (Array.isArray(confirmedRevenue)) {
    return confirmedRevenue
      .map((entry) => {
        if (!entry || typeof entry !== 'object') return null;
        const currency = entry.currency || entry._id;
        const amount = Number(entry.total ?? entry.amount ?? entry.totalAmount ?? entry.revenue ?? 0);
        if (!currency) return null;
        return {
          currency: String(currency).toUpperCase(),
          amount,
          count: entry.count !== undefined ? Number(entry.count) : null,
        };
      })
      .filter(Boolean);
  }

  if (typeof confirmedRevenue === 'object') {
    if ('amount' in confirmedRevenue || 'total' in confirmedRevenue || 'totalAmount' in confirmedRevenue) {
      const currency = confirmedRevenue.currency || fallbackCurrency;
      if (!currency) return [];
      return [
        {
          currency: String(currency).toUpperCase(),
          amount: Number(
            confirmedRevenue.total ?? confirmedRevenue.amount ?? confirmedRevenue.totalAmount ?? 0
          ),
          count: confirmedRevenue.count !== undefined ? Number(confirmedRevenue.count) : null,
        },
      ];
    }

    // Object map keyed by currency code e.g. { EGP: 1500, USD: { total: 200, count: 1 } }
    return Object.entries(confirmedRevenue)
      .filter(([key]) => Boolean(key))
      .map(([currency, val]) => {
        if (val && typeof val === 'object') {
          return {
            currency: String(currency).toUpperCase(),
            amount: Number(val.total ?? val.amount ?? val.totalAmount ?? 0),
            count: val.count !== undefined ? Number(val.count) : null,
          };
        }
        return {
          currency: String(currency).toUpperCase(),
          amount: Number(val || 0),
          count: null,
        };
      });
  }

  if (typeof confirmedRevenue === 'number' && fallbackCurrency) {
    return [
      {
        currency: String(fallbackCurrency).toUpperCase(),
        amount: confirmedRevenue,
        count: null,
      },
    ];
  }

  return [];
}

function normalizeOverview(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const byStatus = normalizeStatusCounts(raw.doctorApplications?.byStatus);
  const hasByStatus = Boolean(raw.doctorApplications?.byStatus);
  const pendingApplications = hasByStatus
    ? (byStatus.pending || 0) + (byStatus.under_review || 0)
    : raw.doctorApplications?.pending ?? raw.pendingApplications ?? null;

  const confirmedRevenueList = normalizeConfirmedRevenue(
    raw.payments?.confirmedRevenue ?? raw.confirmedRevenue,
    raw.payments?.currency || raw.revenue?.currency || raw.currency || null
  );

  // Fallback for legacy/mock revenue object only when payments.confirmedRevenue is absent
  if (
    confirmedRevenueList.length === 0 &&
    raw.revenue &&
    typeof raw.revenue === 'object' &&
    raw.revenue.confirmed !== undefined &&
    raw.revenue.currency
  ) {
    confirmedRevenueList.push({
      currency: String(raw.revenue.currency).toUpperCase(),
      amount: Number(raw.revenue.confirmed || 0),
      count: null,
    });
  }

  return {
    ...raw,
    pendingApplicationsCount: pendingApplications,
    applicationCountsByStatus: byStatus,
    confirmedRevenueByCurrency: confirmedRevenueList,
  };
}

function normalizeDoctorAnalyticsItem(doc) {
  if (!doc || typeof doc !== 'object') return doc;
  const ratingAverage =
    doc.ratingAverage !== undefined
      ? doc.ratingAverage
      : doc.averageRating !== undefined
        ? doc.averageRating
        : null;
  const ratingCount =
    doc.ratingCount !== undefined
      ? doc.ratingCount
      : doc.ratingsCount !== undefined
        ? doc.ratingsCount
        : 0;
  const specialty =
    doc.specialtyName ||
    (typeof doc.specialty === 'string' ? doc.specialty : doc.specialty?.name) ||
    '';

  return {
    ...doc,
    ratingAverage,
    ratingCount,
    specialty,
  };
}

/**
 * Admin Service (strictly supported backend endpoints only)
 * Verified backend routes:
 * GET   /admin/analytics/overview
 * GET   /admin/analytics/doctors
 * GET   /admin/doctor-applications
 * PATCH /admin/doctor-applications/:id ({ action: 'under_review' | 'approved' | 'rejected', rejectionReason })
 * GET   /admin/doctors/:doctorId/documents
 * GET   /admin/doctors/:doctorId/documents/:documentId
 * PATCH /admin/doctors/:doctorId/documents/:documentId ({ status, reviewNote })
 * POST  /admin/doctors
 * PATCH /admin/doctors/:id
 * DELETE /admin/doctors/:id
 */
export const adminService = {
  async getAnalyticsOverview() {
    if (isMockMode()) {
      const succeeded = mockDb.payments.filter((p) => p.status === PAYMENT_STATUSES.SUCCEEDED);
      const revenueByCurrency = succeeded.reduce((acc, p) => {
        const curr = String(p.currency || 'EGP').toUpperCase();
        if (!acc[curr]) acc[curr] = { currency: curr, amount: 0, count: 0 };
        acc[curr].amount += Number(p.amount || 0);
        acc[curr].count += 1;
        return acc;
      }, {});
      const byStatus = mockDb.doctorApplications.reduce(
        (acc, app) => {
          const st = app.status || DOCTOR_APPLICATION_STATUSES.PENDING;
          acc[st] = (acc[st] || 0) + 1;
          return acc;
        },
        { pending: 0, under_review: 0, approved: 0, rejected: 0 }
      );
      return {
        overview: normalizeOverview({
          users: { total: mockDb.users.length },
          doctorApplications: {
            byStatus,
            total: mockDb.doctorApplications.length,
          },
          appointments: { total: mockDb.appointments.length },
          payments: {
            confirmedRevenue: Object.values(revenueByCurrency),
          },
        }),
      };
    }

    const res = await apiClient.get('/admin/analytics/overview');
    const data = extractData(res, res);
    const rawOverview = data?.overview || data;
    return { overview: normalizeOverview(rawOverview) };
  },

  async getDoctorAnalytics(params = {}) {
    if (isMockMode()) {
      return {
        doctors: mockDb.doctors.map((d) =>
          normalizeDoctorAnalyticsItem({
            doctorId: d.id,
            name: d.name,
            specialtyName: d.specialty,
            appointmentsCount: mockDb.appointments.filter((a) => a.doctorId === d.id).length,
            averageRating: d.ratingAverage,
            ratingsCount: d.ratingCount,
          })
        ),
        pagination: null,
      };
    }
    const res = await apiClient.get('/admin/analytics/doctors', { params });
    const data = extractData(res, []);
    const rawDoctors = Array.isArray(data) ? data : data?.doctors || [];
    return {
      doctors: rawDoctors.map(normalizeDoctorAnalyticsItem),
      pagination: extractPagination(res),
    };
  },

  async listDoctorApplications(params = {}) {
    if (isMockMode()) {
      let items = [...mockDb.doctorApplications];
      if (params.status && params.status !== 'all') {
        items = items.filter((a) => a.status === params.status);
      }
      return { applications: items, pagination: { total: items.length, page: 1, limit: 20 } };
    }
    const res = await apiClient.get('/admin/doctor-applications', { params });
    const data = extractData(res, []);
    const list = Array.isArray(data) ? data : data?.applications || [];
    return { applications: list, pagination: extractPagination(res) };
  },

  async reviewDoctorApplication(id, { action, rejectionReason }) {
    const body = {
      action,
      ...(action === DOCTOR_APPLICATION_STATUSES.REJECTED && rejectionReason
        ? { rejectionReason }
        : {}),
    };
    if (isMockMode()) {
      const app = mockDb.doctorApplications.find((a) => (a.id || a._id) === id);
      if (app) {
        app.status = action;
        if (rejectionReason) app.rejectionReason = rejectionReason;
      }
      return { application: app };
    }
    const res = await apiClient.patch(`/admin/doctor-applications/${id}`, body);
    const data = extractData(res, res);
    return { application: data?.application || data };
  },

  async listDoctorDocuments(doctorId) {
    if (isMockMode()) {
      const app = mockDb.doctorApplications.find((a) => a.doctorId === doctorId);
      return { documents: app?.documents || [] };
    }
    const res = await apiClient.get(`/admin/doctors/${doctorId}/documents`);
    const data = extractData(res, []);
    return { documents: Array.isArray(data) ? data : data?.documents || [] };
  },

  async getDoctorDocument(doctorId, documentId) {
    if (isMockMode()) {
      const app = mockDb.doctorApplications.find((a) => a.doctorId === doctorId);
      const doc = (app?.documents || []).find((d) => (d.id || d._id) === documentId);
      return { document: doc || null };
    }
    const res = await apiClient.get(`/admin/doctors/${doctorId}/documents/${documentId}`);
    return { document: extractData(res, res) };
  },

  async fetchDoctorDocumentBlob(doctorId, documentId) {
    if (isMockMode()) {
      return null;
    }
    return apiClient.get(`/admin/doctors/${doctorId}/documents/${documentId}`, {
      responseType: 'blob',
    });
  },

  async reviewDoctorDocument(doctorId, documentId, { status, reviewNote }) {
    const body = { status, ...(reviewNote ? { reviewNote } : {}) };
    if (isMockMode()) {
      const app = mockDb.doctorApplications.find((a) => a.doctorId === doctorId);
      const doc = (app?.documents || []).find((d) => (d.id || d._id) === documentId);
      if (doc) {
        doc.status = status;
        doc.reviewNote = reviewNote || '';
      }
      return { document: doc };
    }
    const res = await apiClient.patch(`/admin/doctors/${doctorId}/documents/${documentId}`, body);
    return { document: extractData(res, res) };
  },

  async createDoctor(payload) {
    const res = await apiClient.post('/admin/doctors', payload);
    return { doctor: extractData(res, res) };
  },

  async updateDoctor(id, payload) {
    const res = await apiClient.patch(`/admin/doctors/${id}`, payload);
    return { doctor: extractData(res, res) };
  },

  async deleteDoctor(id) {
    return apiClient.delete(`/admin/doctors/${id}`);
  },
};
