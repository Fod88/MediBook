import apiClient, { extractData, extractPagination, isMockMode } from './apiClient';
import { mockDb } from './mockStore';

/**
 * Notification Service
 * Verified backend routes:
 * GET   /notifications
 * GET   /notifications/unread-count
 * PATCH /notifications/:id/read
 * PATCH /notifications/read-all
 * PATCH /notifications/preferences
 */
export const notificationService = {
  async list(params = {}) {
    if (isMockMode()) {
      return {
        notifications: mockDb.notifications,
        pagination: { total: mockDb.notifications.length, page: 1, limit: 20 },
      };
    }
    const res = await apiClient.get('/notifications', { params });
    const data = extractData(res, []);
    const list = Array.isArray(data) ? data : data?.notifications || [];
    return { notifications: list, pagination: extractPagination(res) };
  },

  async getUnreadCount() {
    if (isMockMode()) {
      return { count: mockDb.notifications.filter((n) => !n.isRead).length };
    }
    const res = await apiClient.get('/notifications/unread-count');
    const data = extractData(res, res);
    return { count: Number(data?.count ?? data?.unreadCount ?? 0) };
  },

  async markRead(id) {
    if (isMockMode()) {
      const n = mockDb.notifications.find((item) => (item.id || item._id) === id);
      if (n) n.isRead = true;
      return { notification: n };
    }
    const res = await apiClient.patch(`/notifications/${id}/read`);
    return { notification: extractData(res, res) };
  },

  async markAllRead() {
    if (isMockMode()) {
      mockDb.notifications.forEach((item) => {
        item.isRead = true;
      });
      return { success: true };
    }
    return apiClient.patch('/notifications/read-all');
  },

  async updatePreferences(preferences) {
    if (isMockMode()) {
      return { preferences };
    }
    const res = await apiClient.patch('/notifications/preferences', preferences);
    return { preferences: extractData(res, res) };
  },
};
