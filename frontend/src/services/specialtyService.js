import apiClient, { extractData, extractPagination, isMockMode } from './apiClient';
import { generateId, mockDb } from './mockStore';

/**
 * Specialties Service
 * Verified backend routes:
 * GET   /specialties
 * POST  /admin/specialties
 * PATCH /admin/specialties/:id
 * PATCH /admin/specialties/:id/status
 */
export const specialtyService = {
  async list(params = {}) {
    if (isMockMode()) {
      let items = [...mockDb.specialties];
      if (params.activeOnly) {
        items = items.filter((s) => s.isActive);
      }
      return { specialties: items, pagination: { total: items.length, page: 1, limit: items.length } };
    }
    const res = await apiClient.get('/specialties', { params });
    const data = extractData(res, []);
    const list = Array.isArray(data) ? data : data?.specialties || [];
    return { specialties: list, pagination: extractPagination(res) };
  },

  async create({ name, description }) {
    const payload = { name, ...(description ? { description } : {}) };
    if (isMockMode()) {
      const created = {
        id: generateId('spec'),
        slug: String(name || 'specialty').toLowerCase().replace(/\s+/g, '-'),
        name,
        description: description || '',
        isActive: true,
      };
      mockDb.specialties.push(created);
      return { specialty: created };
    }
    const res = await apiClient.post('/admin/specialties', payload);
    return { specialty: extractData(res, res) };
  },

  async update(id, { name, description }) {
    const payload = {
      ...(name !== undefined ? { name } : {}),
      ...(description !== undefined ? { description } : {}),
    };
    if (isMockMode()) {
      const idx = mockDb.specialties.findIndex((s) => (s.id || s._id) === id);
      if (idx !== -1) {
        mockDb.specialties[idx] = { ...mockDb.specialties[idx], ...payload };
        return { specialty: mockDb.specialties[idx] };
      }
      return { specialty: null };
    }
    const res = await apiClient.patch(`/admin/specialties/${id}`, payload);
    return { specialty: extractData(res, res) };
  },

  async updateStatus(id, isActive) {
    if (isMockMode()) {
      const idx = mockDb.specialties.findIndex((s) => (s.id || s._id) === id);
      if (idx !== -1) {
        mockDb.specialties[idx].isActive = Boolean(isActive);
        return { specialty: mockDb.specialties[idx] };
      }
      return { specialty: null };
    }
    const res = await apiClient.patch(`/admin/specialties/${id}/status`, { isActive });
    return { specialty: extractData(res, res) };
  },
};
