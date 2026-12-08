import apiClient, { extractData, isMockMode } from './apiClient';
import { generateId, mockDb } from './mockStore';
import { doctorService } from './doctorService';

/**
 * Doctor Time Off Service
 * Verified backend routes:
 * POST   /doctor/time-off ({ startAt, endAt, reason })
 * GET    /doctors/:doctorId/time-off
 * PATCH  /doctor/time-off/:id ({ startAt, endAt, isActive, reason })
 * DELETE /doctor/time-off/:id
 */
export const timeOffService = {
  async listByDoctor(doctorId) {
    return doctorService.getTimeOff(doctorId);
  },

  async createTimeOff({ startAt, endAt, reason }) {
    const payload = {
      startAt,
      endAt,
      ...(reason ? { reason } : {}),
    };
    if (isMockMode()) {
      const created = {
        id: generateId('toff'),
        doctorId: 'doc_1',
        isActive: true,
        ...payload,
      };
      mockDb.timeOffs.unshift(created);
      return { timeOff: created };
    }
    const res = await apiClient.post('/doctor/time-off', payload);
    const data = extractData(res, res);
    return { timeOff: data?.timeOff || data };
  },

  async updateTimeOff(id, payload) {
    if (isMockMode()) {
      const idx = mockDb.timeOffs.findIndex((t) => (t.id || t._id) === id);
      if (idx !== -1) {
        mockDb.timeOffs[idx] = { ...mockDb.timeOffs[idx], ...payload };
        return { timeOff: mockDb.timeOffs[idx] };
      }
      return { timeOff: null };
    }
    const res = await apiClient.patch(`/doctor/time-off/${id}`, payload);
    const data = extractData(res, res);
    return { timeOff: data?.timeOff || data };
  },

  async deleteTimeOff(id) {
    if (isMockMode()) {
      mockDb.timeOffs = mockDb.timeOffs.filter((t) => (t.id || t._id) !== id);
      return { deleted: true };
    }
    return apiClient.delete(`/doctor/time-off/${id}`);
  },
};
