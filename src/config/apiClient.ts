/**
 * apiClient.ts — Central HTTP Client
 *
 * All API calls in this app go through this client.
 * It automatically:
 *  - Attaches the Bearer token to every request
 *  - Detects 401 (token expired) responses
 *  - Clears auth data and redirects to /login
 *  - Normalises network failures into a clear, user-friendly message
 */

const rawApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();

if (!rawApiBaseUrl) {
  throw new Error(
    'Missing VITE_API_BASE_URL environment variable. Define VITE_API_BASE_URL in .env.local before running the app.'
  );
}

const API_BASE_URL = rawApiBaseUrl.replace(/\/+$/, '');

export class ApiError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * Clears all auth data from localStorage and
 * redirects the user to the login page.
 */
const handleTokenExpiry = (): void => {
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  localStorage.removeItem('user_email');
  localStorage.removeItem('user_data');
  localStorage.removeItem('pending_email');
  localStorage.removeItem('temp_access_token');
  localStorage.removeItem('temp_refresh_token');

  // Redirect to login page
  window.location.href = '/login';
};

/**
 * Main API request function.
 * Use this instead of fetch() directly in all services.
 *
 * @param endpoint - API path e.g. '/api/auth/login/'
 * @param options  - Standard fetch options (method, body, etc.)
 * @param requiresAuth - Whether to attach Bearer token (default: true)
 */
export const apiRequest = async (
  endpoint: string,
  options: RequestInit = {},
  requiresAuth: boolean = true
): Promise<Response> => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  // Attach token if this request needs authentication
  if (requiresAuth) {
    const token = localStorage.getItem('access_token');

    if (!token) {
      // No token at all — send to login immediately
      handleTokenExpiry();
      throw new ApiError('Session expired. Please sign in again.', 401);
    }

    headers['Authorization'] = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError('Connection error. Check your internet and try again.');
  }

  // If backend says 401 (Unauthorized) — token expired or invalid
  if (response.status === 401 && requiresAuth) {
    handleTokenExpiry();
    throw new ApiError('Session expired. Please sign in again.', 401);
  }

  return response;
};

export default API_BASE_URL;
