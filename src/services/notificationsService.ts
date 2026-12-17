import { ApiError, apiRequest } from '../config/apiClient';

export interface NotificationRecipientOption {
  id: number;
  membership_id: string;
  full_name: string;
  is_active_member?: boolean;
}

export interface SendNotificationPayload {
  title: string;
  body: string;
  member_ids?: number[];
  all?: boolean;
  confirm?: boolean;
}

export interface SendNotificationResponse {
  batch_id: string;
  category: 'alert';
  title: string;
  body: string;
  recipient_count: number;
  created_at: string;
}

export interface AdminSentBy {
  id: number | null;
  name: string;
  email: string | null;
}

export interface AdminSentBatch {
  batch_id: string;
  category: string;
  title: string;
  body: string;
  sent_by: AdminSentBy;
  recipient_count: number;
  created_at: string;
}

export interface AdminSentNotificationsListResponse {
  count: number;
  page: number;
  page_size: number;
  next: string | null;
  previous: string | null;
  results: AdminSentBatch[];
}

export interface AdminUnreadCounts {
  unread_count: number;
  unread_messages: number;
  open_reset_requests: number;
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

class NotificationsService {
  async sendNotification(payload: SendNotificationPayload): Promise<SendNotificationResponse> {
    const response = await apiRequest('/api/notifications/send/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJsonResponse<SendNotificationResponse>(response, 'Failed to send notification');
  }

  async listSentBatches(
    page: number = 1,
    pageSize: number = 15
  ): Promise<AdminSentNotificationsListResponse> {
    const params = new URLSearchParams({
      page: String(page),
      page_size: String(pageSize),
    });
    const response = await apiRequest(`/api/notifications/sent/?${params.toString()}`);
    return parseJsonResponse<AdminSentNotificationsListResponse>(
      response,
      'Failed to load sent notification history'
    );
  }

  async listActiveMembers(): Promise<NotificationRecipientOption[]> {
    const response = await apiRequest('/api/members/?all=true');
    const data = await parseJsonResponse<
      NotificationRecipientOption[] | { results?: NotificationRecipientOption[] }
    >(response, 'Failed to load members');
    const list = Array.isArray(data)
      ? data
      : data && Array.isArray(data.results)
      ? data.results
      : [];
    return list.filter((m) => m.is_active_member !== false);
  }

  async getUnreadCount(): Promise<AdminUnreadCounts> {
    const response = await apiRequest('/api/notifications/unread-count/');
    return parseJsonResponse<AdminUnreadCounts>(
      response,
      'Failed to load unread notification count'
    );
  }
}

export const notificationsService = new NotificationsService();
export default notificationsService;
