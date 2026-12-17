import { ApiError, apiRequest } from '../config/apiClient';

export interface OpenResetRequest {
  id: number;
  member_id: number;
  membership_id: string;
  username?: string;
  member_name: string;
  requested_at: string;
}

export interface OpenResetRequestListResponse {
  count: number;
  results: OpenResetRequest[];
}

export interface ActivationCodeResponse {
  membership_id: string;
  username?: string;
  activation_code: string;
  expires_at: string;
}

export interface ResetCodeResponse {
  membership_id: string;
  username?: string;
  reset_code: string;
  expires_at: string;
}

export interface DirectoryMember {
  id: number;
  membership_id: string;
  username?: string;
  full_name: string;
  is_active_member?: boolean;
  collector_name?: string | null;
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

class MemberCodesService {
  async getResetRequests(): Promise<OpenResetRequestListResponse> {
    const response = await apiRequest('/api/members/reset-requests/');
    return parseJsonResponse<OpenResetRequestListResponse>(
      response,
      'Failed to load password reset requests'
    );
  }

  async issueActivationCode(memberId: number): Promise<ActivationCodeResponse> {
    const response = await apiRequest(`/api/members/${memberId}/issue-activation-code/`, {
      method: 'POST',
    });
    return parseJsonResponse<ActivationCodeResponse>(
      response,
      'Failed to issue activation code'
    );
  }

  async issueResetCode(memberId: number): Promise<ResetCodeResponse> {
    const response = await apiRequest(`/api/members/${memberId}/issue-reset-code/`, {
      method: 'POST',
    });
    return parseJsonResponse<ResetCodeResponse>(
      response,
      'Failed to issue password reset code'
    );
  }

  async searchMembers(search?: string): Promise<DirectoryMember[]> {
    const params = new URLSearchParams();
    params.set('all', 'true');
    if (search && search.trim()) {
      params.set('search', search.trim());
    }
    const response = await apiRequest(`/api/members/?${params.toString()}`);
    const data = await parseJsonResponse<DirectoryMember[] | { results?: DirectoryMember[] }>(
      response,
      'Failed to load members'
    );
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.results)) return data.results;
    return [];
  }
}

export const memberCodesService = new MemberCodesService();
export default memberCodesService;
