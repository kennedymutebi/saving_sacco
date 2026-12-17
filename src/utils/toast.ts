import toast from 'react-hot-toast';
import type { ToastOptions } from 'react-hot-toast';

export const TOAST_AUTO_CLOSE_MS = 3500;
export const MAX_VISIBLE_TOASTS = 3;

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

/**
 * Friendly error messages for common HTTP & network failures.
 * Keeps toasts short, clear, and free of sensitive data or raw server traces.
 */
export const FRIENDLY_ERRORS = {
  unauthorized: 'Session expired. Please sign in again.',
  invalidCredentials: 'Invalid email or password.',
  forbidden: "You don't have permission for this action.",
  rateLimited: 'Too many requests. Please wait and try again.',
  network: 'Connection error. Check your internet and try again.',
  server: 'Server error. Please try again shortly.',
  generic: 'Something went wrong. Please try again.',
} as const;

const SENSITIVE_PATTERNS = [
  /bearer\s+[a-z0-9\-._~+/]+=*/i,
  /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/, // JWT
  /password\s*[:=]/i,
  /token\s*[:=]/i,
  /secret\s*[:=]/i,
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i, // email
  /\+?\d[\d\s-]{8,}\d/, // phone / national ID digits
  /<!doctype|<html|<body|traceback|exception\s+value/i,
];

function extractStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const candidate = err as { status?: unknown; response?: { status?: unknown } };
  if (typeof candidate.status === 'number') return candidate.status;
  if (typeof candidate.response?.status === 'number') return candidate.response.status;

  if (err instanceof Error) {
    const match = err.message.match(/\bHTTP\s+(\d{3})\b/i);
    if (match) return Number(match[1]);
  }
  return undefined;
}

function isNetworkFailure(err: unknown, rawMessage: string): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (err instanceof TypeError && /fetch|network|load failed/i.test(rawMessage)) {
    return true;
  }
  return /failed to fetch|networkerror|load failed|err_network|network request failed|connection refused|timeout|econnrefused/i.test(
    rawMessage
  );
}

/**
 * Converts an unknown error into a short, user-friendly, safe toast message.
 * Handles 401, 403, 429, 5xx, and network errors, and strips sensitive data.
 */
export function formatToastError(
  err: unknown,
  fallback: string = FRIENDLY_ERRORS.generic
): string {
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : '';
  const cleaned = rawMessage.replace(/\s+/g, ' ').trim();
  const status = extractStatus(err);

  if (isNetworkFailure(err, cleaned)) {
    return FRIENDLY_ERRORS.network;
  }

  if (status === 401 || /session expired|no authentication token|unauthorized/i.test(cleaned)) {
    if (/invalid email|invalid.*password|invalid credentials/i.test(cleaned)) {
      return FRIENDLY_ERRORS.invalidCredentials;
    }
    return FRIENDLY_ERRORS.unauthorized;
  }

  if (status === 403 || /permission|forbidden|not allowed|not authorized/i.test(cleaned)) {
    return FRIENDLY_ERRORS.forbidden;
  }

  if (status === 429 || /too many requests|rate limit|throttl/i.test(cleaned)) {
    return FRIENDLY_ERRORS.rateLimited;
  }

  if (status !== undefined && status >= 500) {
    return FRIENDLY_ERRORS.server;
  }

  if (!cleaned) {
    return fallback;
  }

  // Strip trailing "(HTTP 4xx)" noise
  const withoutHttpCode = cleaned.replace(/\s*\(HTTP\s+\d{3}\)\s*$/i, '').trim();

  // Never display sensitive data, raw HTML, stack traces, or overly verbose payloads
  if (
    !withoutHttpCode ||
    withoutHttpCode.length > 140 ||
    SENSITIVE_PATTERNS.some((pattern) => pattern.test(withoutHttpCode))
  ) {
    return fallback;
  }

  return withoutHttpCode;
}

/**
 * Application toast helpers backed by react-hot-toast.
 * Supports success, error, warning, and info variants with 3.5s autoClose.
 */
export const notify = {
  success: (message: string, options?: ToastOptions) =>
    toast.success(message, {
      duration: TOAST_AUTO_CLOSE_MS,
      className: 'hh-toast--success',
      ...options,
    }),

  error: (message: string, options?: ToastOptions) =>
    toast.error(message, {
      duration: TOAST_AUTO_CLOSE_MS,
      className: 'hh-toast--error',
      ...options,
    }),

  warning: (message: string, options?: ToastOptions) =>
    toast(message, {
      duration: TOAST_AUTO_CLOSE_MS,
      className: 'hh-toast--warning',
      ...options,
    }),

  info: (message: string, options?: ToastOptions) =>
    toast(message, {
      duration: TOAST_AUTO_CLOSE_MS,
      className: 'hh-toast--info',
      ...options,
    }),

  fromError: (err: unknown, fallback?: string, options?: ToastOptions) =>
    notify.error(formatToastError(err, fallback), options),

  dismiss: toast.dismiss,
};
