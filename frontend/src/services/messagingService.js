import apiClient, { extractData, extractPagination, isMockMode } from './apiClient';
import { generateId, mockDb } from './mockStore';
import { storage } from '../utils/storage';
import { getUserId } from '../constants/roles';

/**
 * Messaging Service
 * Verified backend routes:
 * POST  /conversations (Patient sends { doctorId }; Doctor sends { patientId }; NO appointmentId)
 * GET   /conversations
 * GET   /conversations/:id/messages
 * POST  /conversations/:id/messages ({ body })
 * PATCH /conversations/:id/read
 */
export const messagingService = {
  async listConversations(params = {}) {
    if (isMockMode()) {
      return {
        conversations: mockDb.conversations,
        pagination: { total: mockDb.conversations.length, page: 1, limit: 20 },
      };
    }
    const res = await apiClient.get('/conversations', { params });
    const data = extractData(res, []);
    const list = Array.isArray(data) ? data : data?.conversations || [];
    return { conversations: list, pagination: extractPagination(res) };
  },

  async startConversation({ doctorId, patientId }) {
    const payload = doctorId ? { doctorId } : { patientId };
    if (isMockMode()) {
      const conv = mockDb.conversations[0];
      return { conversation: conv };
    }
    const res = await apiClient.post('/conversations', payload);
    const data = extractData(res, res);
    return { conversation: data?.conversation || data };
  },

  async getMessages(conversationId, params = {}) {
    if (isMockMode()) {
      return {
        messages: mockDb.messages[conversationId] || [],
        hasMore: false,
        nextCursor: null,
        conversation: null,
        pagination: { total: (mockDb.messages[conversationId] || []).length, page: 1, limit: 50 },
      };
    }
    const res = await apiClient.get(`/conversations/${conversationId}/messages`, { params });
    const data = extractData(res, []);
    const list = Array.isArray(data) ? data : data?.messages || [];
    return {
      messages: list,
      hasMore: Boolean(data?.hasMore),
      nextCursor: data?.nextCursor || null,
      conversation: data?.conversation || null,
      pagination: extractPagination(res),
    };
  },

  async sendMessage(conversationId, body) {
    if (isMockMode()) {
      const uid = getUserId(storage.getUser()) || 'usr_patient_1';
      const msg = {
        id: generateId('msg'),
        conversationId,
        senderId: uid,
        body,
        createdAt: new Date().toISOString(),
      };
      if (!mockDb.messages[conversationId]) {
        mockDb.messages[conversationId] = [];
      }
      mockDb.messages[conversationId].push(msg);
      const conv = mockDb.conversations.find((c) => (c.id || c._id) === conversationId);
      if (conv) {
        conv.lastMessage = body;
        conv.updatedAt = msg.createdAt;
      }
      return { message: msg };
    }
    const res = await apiClient.post(`/conversations/${conversationId}/messages`, { body });
    const data = extractData(res, res);
    return { message: data?.message || data };
  },

  async markRead(conversationId) {
    if (isMockMode()) {
      const conv = mockDb.conversations.find((c) => (c.id || c._id) === conversationId);
      if (conv) conv.unreadCount = 0;
      return { success: true };
    }
    return apiClient.patch(`/conversations/${conversationId}/read`);
  },
};
