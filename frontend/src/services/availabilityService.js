import apiClient, { extractData, isMockMode } from './apiClient';
import { generateId, mockDb } from './mockStore';
import { doctorService } from './doctorService';

/**
 * Doctor Availability Service
 * Verified backend routes:
 * POST  /doctor/availability
 * GET   /doctors/:doctorId/availability
 * PATCH /doctor/availability/:id
 * PATCH /doctor/availability/:id/status
 */
export const availabilityService = {
  async listByDoctor(doctorId) {
    return doctorService.getAvailability(doctorId);
  },

  async createSlot({ dayOfWeek, startTime, endTime, slotDurationMinutes = 30 }) {
    const payload = {
      dayOfWeek: Number(dayOfWeek),
      startTime,
      endTime,
      slotDurationMinutes: Number(slotDurationMinutes),
    };
    if (isMockMode()) {
      const created = {
        id: generateId('avl'),
        doctorId: 'doc_1',
        isActive: true,
        ...payload,
      };
      mockDb.availabilities.push(created);
      return { availability: created };
    }
    const res = await apiClient.post('/doctor/availability', payload);
    const data = extractData(res, res);
    return { availability: data?.availability || data };
  },

  async updateSlot(id, payload) {
    if (isMockMode()) {
      const idx = mockDb.availabilities.findIndex((a) => (a.id || a._id) === id);
      if (idx !== -1) {
        mockDb.availabilities[idx] = { ...mockDb.availabilities[idx], ...payload };
        return { availability: mockDb.availabilities[idx] };
      }
      return { availability: null };
    }
    const res = await apiClient.patch(`/doctor/availability/${id}`, payload);
    const data = extractData(res, res);
    return { availability: data?.availability || data };
  },

  async toggleStatus(id, isActive) {
    if (isMockMode()) {
      const idx = mockDb.availabilities.findIndex((a) => (a.id || a._id) === id);
      if (idx !== -1) {
        mockDb.availabilities[idx].isActive = Boolean(isActive);
        return { availability: mockDb.availabilities[idx] };
      }
      return { availability: null };
    }
    const res = await apiClient.patch(`/doctor/availability/${id}/status`, { isActive: Boolean(isActive) });
    const data = extractData(res, res);
    return { availability: data?.availability || data };
  },
};
