import apiClient, { ApiError, extractData, extractPagination, isMockMode } from './apiClient';
import { mockDb } from './mockStore';
import { getUserId } from '../constants/roles';
import { getEntityId } from '../utils/formatters';
import { storage } from '../utils/storage';

function extractObjectId(value) {
  return getEntityId(value) || null;
}

export function normalizeDoctor(raw) {
  if (!raw || typeof raw !== 'object') return raw;

  const id = extractObjectId(raw.id || raw._id);
  const populatedSpecialty =
    raw.specialty && typeof raw.specialty === 'object' ? raw.specialty : null;

  const specialty =
    raw.specialtyName ||
    (populatedSpecialty ? populatedSpecialty.name || populatedSpecialty.nameEn : null) ||
    (typeof raw.specialty === 'string' ? raw.specialty : '') ||
    '';

  const ratingAverage =
    raw.ratingAverage !== undefined
      ? raw.ratingAverage
      : raw.averageRating !== undefined
        ? raw.averageRating
        : null;

  const ratingCount =
    raw.ratingCount !== undefined
      ? raw.ratingCount
      : raw.ratingsCount !== undefined
        ? raw.ratingsCount
        : 0;

  const avatarUrl = raw.avatarUrl || raw.profileImageUrl || '';
  const experienceYears =
    raw.experienceYears !== undefined
      ? raw.experienceYears
      : raw.yearsOfExperience !== undefined
        ? raw.yearsOfExperience
        : 0;

  return {
    ...raw,
    ...(id ? { id } : {}),
    specialty,
    ...(populatedSpecialty
      ? { specialtyId: extractObjectId(populatedSpecialty), specialtyObj: populatedSpecialty }
      : {}),
    ratingAverage,
    ratingCount,
    avatarUrl,
    experienceYears,
  };
}

/**
 * Doctors Discovery Service
 * Verified backend routes:
 * GET /doctors
 * GET /doctors/:id
 * GET /doctors/:doctorId/availability
 * GET /doctors/:doctorId/time-off
 * GET /doctors/:doctorId/reviews
 * (Note: /doctors/:id/slots does NOT exist)
 */
export const doctorService = {
  async list(params = {}) {
    if (isMockMode()) {
      let items = mockDb.doctors
        .filter((d) => d.isActive !== false)
        .map(normalizeDoctor);
      if (params.name) {
        const q = params.name.trim().toLowerCase();
        items = items.filter((d) => (d.name || '').toLowerCase().includes(q));
      }
      if (params.specialty) {
        const sp = params.specialty.trim().toLowerCase();
        items = items.filter((d) => (d.specialty || '').toLowerCase() === sp);
      }
      if (params.governorate) {
        items = items.filter(
          (d) => (d.governorate || '').toLowerCase() === params.governorate.toLowerCase()
        );
      }
      if (params.city) {
        items = items.filter((d) => (d.city || '').toLowerCase() === params.city.toLowerCase());
      }
      if (params.minFee) {
        items = items.filter((d) => Number(d.consultationFee || 0) >= Number(params.minFee));
      }
      if (params.maxFee) {
        items = items.filter((d) => Number(d.consultationFee || 0) <= Number(params.maxFee));
      }
      if (params.minRating) {
        items = items.filter((d) => Number(d.ratingAverage || 0) >= Number(params.minRating));
      }
      if (params.sort === 'price_asc') {
        items.sort((a, b) => (a.consultationFee || 0) - (b.consultationFee || 0));
      } else if (params.sort === 'price_desc') {
        items.sort((a, b) => (b.consultationFee || 0) - (a.consultationFee || 0));
      } else if (params.sort === 'experience') {
        items.sort((a, b) => (b.experienceYears || 0) - (a.experienceYears || 0));
      } else if (params.sort === 'name') {
        items.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      } else {
        items.sort((a, b) => (b.ratingAverage || 0) - (a.ratingAverage || 0));
      }
      return {
        doctors: items,
        pagination: {
          total: items.length,
          page: Number(params.page || 1),
          limit: Number(params.limit || 20),
        },
      };
    }

    const res = await apiClient.get('/doctors', { params });
    const data = extractData(res, []);
    const rawDoctors = Array.isArray(data) ? data : data?.doctors || [];
    return {
      doctors: rawDoctors.map(normalizeDoctor),
      pagination: extractPagination(res),
    };
  },

  async getById(id) {
    if (isMockMode()) {
      const doctor = mockDb.doctors.find((d) => getEntityId(d) === id);
      if (!doctor) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Doctor not found' });
      return { doctor: normalizeDoctor(doctor) };
    }
    const res = await apiClient.get(`/doctors/${id}`);
    const data = extractData(res, null);
    const rawDoctor = Array.isArray(data) ? data[0] : data?.doctor || data;
    if (!rawDoctor) throw new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Doctor not found' });
    return { doctor: normalizeDoctor(rawDoctor) };
  },

  async getAvailability(doctorId) {
    if (isMockMode()) {
      return {
        availabilities: mockDb.availabilities.filter((a) => a.doctorId === doctorId),
      };
    }
    const res = await apiClient.get(`/doctors/${doctorId}/availability`);
    const data = extractData(res, []);
    const list = Array.isArray(data) ? data : data?.availabilities || data?.availability || [];
    return { availabilities: list };
  },

  async getTimeOff(doctorId) {
    if (isMockMode()) {
      return {
        timeOffs: mockDb.timeOffs.filter((t) => t.doctorId === doctorId),
      };
    }
    const res = await apiClient.get(`/doctors/${doctorId}/time-off`);
    const data = extractData(res, []);
    const list = Array.isArray(data) ? data : data?.timeOffs || data?.timeOff || [];
    return { timeOffs: list };
  },

  async getReviews(doctorId, params = {}) {
    if (isMockMode()) {
      const items = mockDb.reviews.filter((r) => r.doctorId === doctorId && r.isVisible !== false);
      return { reviews: items, pagination: { total: items.length, page: 1, limit: 20 } };
    }
    const res = await apiClient.get(`/doctors/${doctorId}/reviews`, { params });
    const data = extractData(res, []);
    const reviews = Array.isArray(data) ? data : data?.reviews || [];
    return { reviews, pagination: extractPagination(res) };
  },

  async getMyProfile() {
    if (isMockMode()) {
      const uid = getUserId(storage.getUser());
      const doctor =
        mockDb.doctors.find((d) => extractObjectId(d.userId) === uid) || mockDb.doctors[0] || null;
      return { doctor: doctor ? normalizeDoctor(doctor) : null };
    }
    const res = await apiClient.get('/doctor/profile');
    const data = extractData(res, res);
    const rawDoctor = data?.doctor || data;
    return { doctor: rawDoctor ? normalizeDoctor(rawDoctor) : null };
  },

  async updateMyProfile(payload) {
    if (isMockMode()) {
      const uid = getUserId(storage.getUser());
      const doctor =
        mockDb.doctors.find((d) => extractObjectId(d.userId) === uid) || mockDb.doctors[0] || null;
      if (doctor) Object.assign(doctor, payload);
      return { doctor: doctor ? normalizeDoctor(doctor) : null };
    }
    const res = await apiClient.patch('/doctor/profile', payload);
    const data = extractData(res, res);
    const rawDoctor = data?.doctor || data;
    return { doctor: rawDoctor ? normalizeDoctor(rawDoctor) : null };
  },

  // Resolve real doctor document ID from /doctor/profile, user payload, or application
  async resolveMyDoctorId(user) {
    const directId =
      extractObjectId(user?.doctorId) ||
      extractObjectId(user?.doctorProfile) ||
      extractObjectId(user?.doctor);
    if (directId) return directId;

    const uid = getUserId(user);
    if (!uid) return null;

    if (isMockMode()) {
      const match = mockDb.doctors.find((d) => extractObjectId(d.userId) === uid);
      return match ? extractObjectId(match) : null;
    }

    try {
      const profileRes = await this.getMyProfile();
      const profileId = extractObjectId(profileRes?.doctor);
      if (profileId) return profileId;
    } catch {
      // User may be an applicant without an active doctor profile yet
    }

    try {
      const appRes = await apiClient.get('/doctor-applications/me');
      const appData = extractData(appRes, appRes);
      const app = appData?.application || appData;
      const appDoctorId =
        extractObjectId(app?.doctorId) ||
        extractObjectId(app?.doctor) ||
        extractObjectId(appData?.doctorId) ||
        extractObjectId(appData?.doctor);
      if (appDoctorId) return appDoctorId;
    } catch {
      // Ignore if applicant record is absent
    }

    return null;
  },
};
