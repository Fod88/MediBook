import apiClient, { ApiError, extractData, extractPagination, isMockMode } from './apiClient';
import { generateId, mockDb } from './mockStore';
import {
  APPOINTMENT_STATUSES,
  DOCTOR_ALLOWED_APPOINTMENT_TRANSITIONS,
} from '../constants/statuses';
import { storage } from '../utils/storage';
import { getUserId } from '../constants/roles';

/**
 * Appointment Service
 * Verified backend routes:
 * POST  /appointments ({ doctorId, startAt }) - Patient only
 * GET   /patient/appointments - Patient only
 * GET   /doctor/appointments - Doctor only
 * GET   /appointments/:id - Patient / Doctor / Admin
 * PATCH /appointments/:id/cancel ({ cancellationReason })
 * PATCH /doctor/appointments/:id/status ({ status: 'completed' | 'no_show' })
 */
export const appointmentService = {
  async create({ doctorId, startAt }) {
    if (isMockMode()) {
      const user = storage.getUser();
      const doctor = mockDb.doctors.find((d) => (d.id || d._id) === doctorId);
      if (!doctor) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Doctor not found' });

      const targetTime = new Date(startAt).getTime();
      const conflict = mockDb.appointments.some(
        (a) =>
          a.doctorId === doctorId &&
          new Date(a.startAt).getTime() === targetTime &&
          a.status !== APPOINTMENT_STATUSES.CANCELLED
      );
      if (conflict) {
        throw new ApiError({ status: 409, code: 'SLOT_CONFLICT', message: 'Selected slot conflicts with existing booking' });
      }

      const endAt = new Date(targetTime + 30 * 60 * 1000).toISOString();
      const created = {
        id: generateId('apt'),
        patientId: getUserId(user) || 'usr_patient_1',
        patientName: user?.name || 'Patient',
        doctorId: doctor.id || doctor._id,
        doctorName: doctor.name,
        specialty: doctor.specialty,
        startAt,
        endAt,
        status: APPOINTMENT_STATUSES.PENDING_PAYMENT,
        holdExpiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        fee: doctor.consultationFee,
        currency: doctor.currency || 'EGP',
        createdAt: new Date().toISOString(),
      };
      mockDb.appointments.unshift(created);
      return { appointment: created };
    }

    const res = await apiClient.post('/appointments', { doctorId, startAt });
    const data = extractData(res, res);
    return { appointment: data?.appointment || data };
  },

  async listPatientAppointments(params = {}) {
    if (isMockMode()) {
      const uid = getUserId(storage.getUser());
      let items = mockDb.appointments.filter((a) => !uid || a.patientId === uid);
      if (params.status && params.status !== 'all') {
        items = items.filter((a) => a.status === params.status);
      }
      return { appointments: items, pagination: { total: items.length, page: 1, limit: 20 } };
    }
    const res = await apiClient.get('/patient/appointments', { params });
    const data = extractData(res, []);
    const list = Array.isArray(data) ? data : data?.appointments || [];
    return { appointments: list, pagination: extractPagination(res) };
  },

  async listDoctorAppointments(params = {}) {
    if (isMockMode()) {
      let items = [...mockDb.appointments];
      if (params.status && params.status !== 'all') {
        items = items.filter((a) => a.status === params.status);
      }
      return { appointments: items, pagination: { total: items.length, page: 1, limit: 20 } };
    }
    const res = await apiClient.get('/doctor/appointments', { params });
    const data = extractData(res, []);
    const list = Array.isArray(data) ? data : data?.appointments || [];
    return { appointments: list, pagination: extractPagination(res) };
  },

  async getById(id) {
    if (isMockMode()) {
      const apt = mockDb.appointments.find((a) => (a.id || a._id) === id);
      if (!apt) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Appointment not found' });
      const payment = mockDb.payments.find((p) => p.appointmentId === id) || null;
      return { appointment: apt, payment };
    }
    const res = await apiClient.get(`/appointments/${id}`);
    const data = extractData(res, res);
    const appointment = data?.appointment || data;
    const payment = data?.payment || res?.payment || appointment?.payment || null;
    return { appointment, payment };
  },

  async cancel(id, cancellationReason = '') {
    const body = cancellationReason ? { cancellationReason } : {};
    if (isMockMode()) {
      const idx = mockDb.appointments.findIndex((a) => (a.id || a._id) === id);
      if (idx === -1) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Not found' });
      mockDb.appointments[idx].status = APPOINTMENT_STATUSES.CANCELLED;
      mockDb.appointments[idx].cancellationReason = cancellationReason;
      return { appointment: mockDb.appointments[idx] };
    }
    const res = await apiClient.patch(`/appointments/${id}/cancel`, body);
    const data = extractData(res, res);
    return { appointment: data?.appointment || data };
  },

  async updateDoctorStatus(id, status) {
    if (!DOCTOR_ALLOWED_APPOINTMENT_TRANSITIONS.includes(status)) {
      throw new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'Allowed statuses are completed or no_show',
      });
    }
    if (isMockMode()) {
      const idx = mockDb.appointments.findIndex((a) => (a.id || a._id) === id);
      if (idx === -1) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Not found' });
      mockDb.appointments[idx].status = status;
      return { appointment: mockDb.appointments[idx] };
    }
    const res = await apiClient.patch(`/doctor/appointments/${id}/status`, { status });
    const data = extractData(res, res);
    return { appointment: data?.appointment || data };
  },
};
