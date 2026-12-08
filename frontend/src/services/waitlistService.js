import apiClient, { extractData, extractPagination, isMockMode } from './apiClient';
import { generateId, mockDb } from './mockStore';
import { APPOINTMENT_STATUSES, WAITLIST_STATUSES } from '../constants/statuses';
import { storage } from '../utils/storage';
import { getUserId } from '../constants/roles';

/**
 * Waitlist Service
 * Verified backend routes:
 * POST   /waitlist ({ doctorId, slotStart, slotEnd })
 * GET    /waitlist/me
 * DELETE /waitlist/:id
 * POST   /waitlist/:id/claim
 */
export const waitlistService = {
  async listMyWaitlist(params = {}) {
    if (isMockMode()) {
      const uid = getUserId(storage.getUser());
      const entries = mockDb.waitlistEntries.filter((w) => !uid || w.patientId === uid);
      return { entries, pagination: { total: entries.length, page: 1, limit: 20 } };
    }
    const res = await apiClient.get('/waitlist/me', { params });
    const data = extractData(res, []);
    const list = Array.isArray(data) ? data : data?.entries || data?.waitlist || [];
    return { entries: list, pagination: extractPagination(res) };
  },

  async join({ doctorId, slotStart, slotEnd }) {
    if (isMockMode()) {
      const user = storage.getUser();
      const doctor = mockDb.doctors.find((d) => (d.id || d._id) === doctorId);
      const created = {
        id: generateId('wl'),
        patientId: getUserId(user) || 'usr_patient_1',
        doctorId,
        doctorName: doctor?.name || '',
        specialty: doctor?.specialty || '',
        slotStart,
        slotEnd,
        status: WAITLIST_STATUSES.WAITING,
        createdAt: new Date().toISOString(),
      };
      mockDb.waitlistEntries.unshift(created);
      return { entry: created };
    }
    const res = await apiClient.post('/waitlist', { doctorId, slotStart, slotEnd });
    const data = extractData(res, res);
    return { entry: data?.entry || data };
  },

  async leave(id) {
    if (isMockMode()) {
      mockDb.waitlistEntries = mockDb.waitlistEntries.filter((w) => (w.id || w._id) !== id);
      return { removed: true };
    }
    return apiClient.delete(`/waitlist/${id}`);
  },

  async claim(id) {
    if (isMockMode()) {
      const entry = mockDb.waitlistEntries.find((w) => (w.id || w._id) === id);
      if (entry) {
        entry.status = WAITLIST_STATUSES.CLAIMED;
        const doctor = mockDb.doctors.find((d) => (d.id || d._id) === entry.doctorId);
        const apt = {
          id: generateId('apt'),
          patientId: entry.patientId,
          patientName: storage.getUser()?.name || 'Patient',
          doctorId: entry.doctorId,
          doctorName: entry.doctorName,
          specialty: entry.specialty,
          startAt: entry.slotStart,
          endAt: entry.slotEnd,
          status: APPOINTMENT_STATUSES.PENDING_PAYMENT,
          fee: doctor?.consultationFee || 500,
          currency: doctor?.currency || 'EGP',
          createdAt: new Date().toISOString(),
        };
        mockDb.appointments.unshift(apt);
        return { appointment: apt, entry };
      }
      return { appointment: null };
    }
    const res = await apiClient.post(`/waitlist/${id}/claim`);
    const data = extractData(res, res);
    return {
      appointment: data?.appointment || data,
      entry: data?.entry || null,
    };
  },
};
