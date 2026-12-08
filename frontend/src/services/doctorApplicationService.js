import apiClient, { extractData, isMockMode } from './apiClient';
import { generateId, mockDb } from './mockStore';
import { DOCTOR_APPLICATION_STATUSES, DOCUMENT_REVIEW_STATUSES } from '../constants/statuses';
import { storage } from '../utils/storage';
import { getUserId } from '../constants/roles';

/**
 * Doctor Application & Binary Upload Service
 * Verified backend routes:
 * POST /doctor-applications (Patient only, requires verified email)
 * GET  /doctor-applications/me
 * POST /doctor/profile-image (RAW BINARY body, image/jpeg | image/png, <= 5 MB)
 * POST /doctor/verification-documents?documentType=...&filename=... (RAW BINARY body, application/pdf | image/jpeg | image/png, <= 10 MB)
 */
export const doctorApplicationService = {
  async getMyApplication() {
    if (isMockMode()) {
      const uid = getUserId(storage.getUser());
      const app = mockDb.doctorApplications.find((a) => a.userId === uid) || null;
      return { application: app };
    }
    const res = await apiClient.get('/doctor-applications/me');
    const data = extractData(res, null);
    return { application: data?.application || data };
  },

  async listMyVerificationDocuments() {
    if (isMockMode()) {
      const uid = getUserId(storage.getUser());
      const app = mockDb.doctorApplications.find((a) => a.userId === uid) || mockDb.doctorApplications[0];
      return { documents: app?.documents || [] };
    }
    const res = await apiClient.get('/doctor/verification-documents');
    const data = extractData(res, []);
    return { documents: Array.isArray(data) ? data : data?.documents || [] };
  },

  async submitApplication(payload) {
    const body = {
      specialty: payload.specialty,
      bio: payload.bio,
      experienceYears: Number(payload.experienceYears),
      consultationFee: Number(payload.consultationFee),
      clinicAddress: payload.clinicAddress,
      ...(payload.governorate ? { governorate: payload.governorate } : {}),
      ...(payload.city ? { city: payload.city } : {}),
      ...(payload.area ? { area: payload.area } : {}),
      ...(Array.isArray(payload.qualifications) && payload.qualifications.length > 0
        ? { qualifications: payload.qualifications }
        : {}),
      ...(payload.location ? { location: payload.location } : {}),
    };

    if (isMockMode()) {
      const user = storage.getUser();
      const uid = getUserId(user) || 'usr_patient_1';
      let existing = mockDb.doctorApplications.find((a) => a.userId === uid);
      if (existing) {
        Object.assign(existing, {
          ...body,
          status: DOCTOR_APPLICATION_STATUSES.PENDING,
          submittedAt: new Date().toISOString(),
        });
      } else {
        existing = {
          id: generateId('app'),
          userId: uid,
          applicantName: user?.name || 'Applicant',
          email: user?.email || '',
          documents: [],
          rejectionReason: '',
          ...body,
          status: DOCTOR_APPLICATION_STATUSES.PENDING,
          submittedAt: new Date().toISOString(),
        };
        mockDb.doctorApplications.unshift(existing);
      }
      return { application: existing };
    }

    const res = await apiClient.post('/doctor-applications', body);
    const data = extractData(res, res);
    return { application: data?.application || data };
  },

  async uploadProfileImage(file) {
    if (isMockMode()) {
      return { avatarUrl: URL.createObjectURL(file) };
    }
    const res = await apiClient.post('/doctor/profile-image', file, {
      headers: {
        'Content-Type': file.type,
      },
      transformRequest: [(data) => data],
    });
    return extractData(res, res);
  },

  async uploadVerificationDocument({ file, documentType, filename }) {
    const safeName = filename || file.name;
    if (isMockMode()) {
      const doc = {
        id: generateId('docfile'),
        documentType,
        filename: safeName,
        mimeType: file.type,
        size: file.size,
        status: DOCUMENT_REVIEW_STATUSES.PENDING,
        uploadedAt: new Date().toISOString(),
      };
      const uid = getUserId(storage.getUser());
      const app = mockDb.doctorApplications.find((a) => a.userId === uid) || mockDb.doctorApplications[0];
      if (app) {
        app.documents = [...(app.documents || []), doc];
      }
      return { document: doc };
    }

    const res = await apiClient.post('/doctor/verification-documents', file, {
      params: {
        documentType,
        filename: safeName,
      },
      headers: {
        'Content-Type': file.type,
      },
      transformRequest: [(data) => data],
    });
    const data = extractData(res, res);
    return { document: data?.document || data };
  },
};
