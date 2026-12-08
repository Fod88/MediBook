import apiClient, { extractData, isMockMode } from './apiClient';
import { generateId, mockDb } from './mockStore';
import { doctorService } from './doctorService';
import { storage } from '../utils/storage';
import { getUserId } from '../constants/roles';

/**
 * Reviews Service
 * Verified backend routes:
 * POST  /appointments/:id/review (Patient only, body: { rating, comment })
 * GET   /doctors/:doctorId/reviews
 * PATCH /admin/reviews/:id/visibility (Admin only, body: { visible })
 */
export const reviewService = {
  async listByDoctor(doctorId, params = {}) {
    return doctorService.getReviews(doctorId, params);
  },

  async createForAppointment(appointmentId, { rating, comment }) {
    const body = {
      rating: Number(rating),
      ...(comment ? { comment } : {}),
    };
    if (isMockMode()) {
      const user = storage.getUser();
      const apt = mockDb.appointments.find((a) => (a.id || a._id) === appointmentId);
      const created = {
        id: generateId('rev'),
        appointmentId,
        patientId: getUserId(user) || 'usr_patient_1',
        patientName: user?.name || 'Patient',
        doctorId: apt?.doctorId || '',
        doctorName: apt?.doctorName || '',
        rating: Number(rating),
        comment: comment || '',
        isVisible: true,
        createdAt: new Date().toISOString(),
      };
      mockDb.reviews.unshift(created);
      return { review: created };
    }
    const res = await apiClient.post(`/appointments/${appointmentId}/review`, body);
    const data = extractData(res, res);
    return { review: data?.review || data };
  },

  async setVisibility(reviewId, visible) {
    if (isMockMode()) {
      const rev = mockDb.reviews.find((r) => (r.id || r._id) === reviewId);
      if (rev) rev.isVisible = Boolean(visible);
      return { review: rev };
    }
    const res = await apiClient.patch(`/admin/reviews/${reviewId}/visibility`, {
      visible: Boolean(visible),
    });
    const data = extractData(res, res);
    return { review: data?.review || data };
  },
};
