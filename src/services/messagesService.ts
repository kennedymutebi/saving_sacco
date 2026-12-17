import { ApiError, apiRequest } from '../config/apiClient';

export type MessageSenderRole = 'member' | 'admin';

export interface AdminConversationSummary {
  member_id: number;
  membership_id: string;
  member_name: string;
  unread_count: number;
  last_message_preview: string;
  last_message_sender: MessageSenderRole;
  last_message_at: string;
}

export interface AdminConversationsListResponse {
  count: number;
  page: number;
  page_size: number;
  next: string | null;
  previous: string | null;
  results: AdminConversationSummary[];
}

export interface AdminChatMessage {
  id: string;
  text: string;
  sender_role: MessageSenderRole;
  sender_id: number | null;
  sender_name: string;
  is_read: boolean;
  date_label: string;
  created_at: string;
}

export interface AdminConversationThreadResponse {
  member_id: number;
  membership_id: string;
  member_name: string;
  count: number;
  page: number;
  page_size: number;
  next: string | null;
  previous: string | null;
  messages: AdminChatMessage[];
}

async function parseJsonResponse<T>(response: Response, fallbackMessage: string): Promise<T> {
  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    if (response.status === 403) {
      throw new ApiError("You don't have permission for this action.", 403);
    }

    if (response.status === 429) {
      throw new ApiError('Too many requests. Please wait and try again.', 429);
    }

    if (response.status === 404) {
      const detail = typeof data?.detail === 'string' ? data.detail : null;
      throw new Error(detail || 'Conversation not found.');
    }

    if (data && typeof data === 'object') {
      const detail =
        (typeof data.detail === 'string' && data.detail) ||
        (typeof data.message === 'string' && data.message) ||
        (typeof data.error === 'string' && data.error) ||
        (Array.isArray(data.non_field_errors) && data.non_field_errors.join(', '));
      if (detail) {
        throw new Error(detail);
      }

      const fieldMessages = Object.entries(data)
        .map(([key, val]) => `${key}: ${Array.isArray(val) ? val.join(', ') : String(val)}`)
        .join('; ');
      if (fieldMessages) {
        throw new Error(fieldMessages);
      }
    }

    throw new ApiError(`${fallbackMessage} (HTTP ${response.status})`, response.status);
  }

  return data as T;
}

class MessagesService {
  async listConversations(
    page: number = 1,
    pageSize: number = 20
  ): Promise<AdminConversationsListResponse> {
    const params = new URLSearchParams({
      page: String(page),
      page_size: String(pageSize),
    });
    const response = await apiRequest(`/api/messages/conversations/?${params.toString()}`);
    return parseJsonResponse<AdminConversationsListResponse>(
      response,
      'Failed to load conversations'
    );
  }

  async getConversationThread(
    memberId: number,
    page: number = 1,
    pageSize: number = 30
  ): Promise<AdminConversationThreadResponse> {
    const params = new URLSearchParams({
      page: String(page),
      page_size: String(pageSize),
    });
    const response = await apiRequest(
      `/api/messages/conversations/${memberId}/?${params.toString()}`
    );
    return parseJsonResponse<AdminConversationThreadResponse>(
      response,
      'Failed to load conversation thread'
    );
  }

  async replyToConversation(memberId: number, text: string): Promise<AdminChatMessage> {
    const response = await apiRequest(`/api/messages/conversations/${memberId}/reply/`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
    return parseJsonResponse<AdminChatMessage>(response, 'Failed to send reply');
  }
}

export const messagesService = new MessagesService();
export default messagesService;
