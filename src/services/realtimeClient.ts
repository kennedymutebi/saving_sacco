/**
 * AdminRealtimeClient — Single WebSocket connection + updated_since fallback polling.
 *
 * Connects to `/ws/realtime/?token=<access_token>` using the same JWT stored in
 * localStorage (`access_token`). Reconnects with growing exponential backoff on
 * drop and immediately when the browser tab becomes visible or regains network.
 * When disconnected, polls `GET /api/realtime/updates/?updated_since=...` every
 * few seconds and delivers changed records through the exact same event stream.
 */

import API_BASE_URL, { apiRequest } from '../config/apiClient';

export type RealtimeConnectionStatus = 'disconnected' | 'connecting' | 'connected';

export interface RealtimeEvent {
  type: string;
  data: Record<string, unknown>;
  timestamp?: string;
}

export type RealtimeEventListener = (event: RealtimeEvent) => void;
export type RealtimeStatusListener = (status: RealtimeConnectionStatus) => void;

export interface WebSocketLike {
  readyState: number;
  onopen: ((ev: Event) => void) | null;
  onmessage: ((ev: MessageEvent) => void) | null;
  onerror: ((ev: Event) => void) | null;
  onclose: ((ev: CloseEvent) => void) | null;
  send: (data: string) => void;
  close: (code?: number, reason?: string) => void;
}

export interface AdminUpdatesResponse {
  server_time: string;
  has_changes: boolean;
  dashboard_changed: boolean;
  unread_count?: number;
  unread_messages_count: number;
  open_reset_requests?: number;
  savings: Array<Record<string, unknown>>;
  withdrawals: Array<Record<string, unknown>>;
  messages: Array<Record<string, unknown>>;
  sent_notifications_count: number;
}

export interface AdminRealtimeClientOptions {
  apiBaseUrl?: string;
  getToken?: () => string | null;
  createWebSocket?: (url: string) => WebSocketLike;
  fetchUpdates?: (updatedSince: string | null) => Promise<AdminUpdatesResponse>;
  initialBackoffMs?: number;
  maxBackoffMs?: number;
  fallbackPollIntervalMs?: number;
  pingIntervalMs?: number;
}

const WS_OPEN = 1;

/**
 * Pure helper mapping an HTTP(S) API base URL to `ws(s)://host/ws/realtime/?token=...`.
 */
export function buildAdminWsUrl(apiBaseUrl: string, token: string): string {
  const parsed = new URL(apiBaseUrl.trim());
  const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = new URL(`${wsProtocol}//${parsed.host}/ws/realtime/`);
  url.searchParams.set('token', token);
  return url.toString();
}

export class AdminRealtimeClient {
  private readonly apiBaseUrl: string;
  private readonly getToken: () => string | null;
  private readonly createWebSocket: (url: string) => WebSocketLike;
  private readonly fetchUpdates: (updatedSince: string | null) => Promise<AdminUpdatesResponse>;
  private readonly initialBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly fallbackPollIntervalMs: number;
  private readonly pingIntervalMs: number;

  private ws: WebSocketLike | null = null;
  private status: RealtimeConnectionStatus = 'disconnected';
  private active = false;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private fallbackTimer: ReturnType<typeof setInterval> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pollingInFlight = false;
  private lastServerTime: string | null = null;

  private readonly eventListeners = new Set<RealtimeEventListener>();
  private readonly statusListeners = new Set<RealtimeStatusListener>();

  private readonly handleVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.reconnectNow();
    }
  };

  private readonly handleOnline = () => {
    this.reconnectNow();
  };

  constructor(options: AdminRealtimeClientOptions = {}) {
    this.apiBaseUrl = options.apiBaseUrl ?? API_BASE_URL;
    this.getToken = options.getToken ?? (() => localStorage.getItem('access_token'));
    this.createWebSocket = options.createWebSocket ?? ((url) => new WebSocket(url));
    this.fetchUpdates =
      options.fetchUpdates ??
      (async (updatedSince) => {
        const query = updatedSince
          ? `?updated_since=${encodeURIComponent(updatedSince)}`
          : '';
        const response = await apiRequest(`/api/realtime/updates/${query}`, {
          method: 'GET',
        });
        if (!response.ok) {
          throw new Error(`Updates request failed (${response.status})`);
        }
        return (await response.json()) as AdminUpdatesResponse;
      });
    this.initialBackoffMs = options.initialBackoffMs ?? 1000;
    this.maxBackoffMs = options.maxBackoffMs ?? 30000;
    this.fallbackPollIntervalMs = options.fallbackPollIntervalMs ?? 5000;
    this.pingIntervalMs = options.pingIntervalMs ?? 25000;
  }

  getStatus(): RealtimeConnectionStatus {
    return this.status;
  }

  subscribe(listener: RealtimeEventListener): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  subscribeStatus(listener: RealtimeStatusListener): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.reconnectAttempt = 0;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibility);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
    }

    this.connect();
  }

  stop(): void {
    this.active = false;
    this.reconnectAttempt = 0;

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibility);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
    }

    this.clearTimers();
    this.closeSocket();
    this.setStatus('disconnected');
  }

  reconnectNow(): void {
    if (!this.active) return;
    if (this.status === 'connected') {
      this.sendPing();
      return;
    }
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.reconnectAttempt = 0;
    this.connect();
  }

  async pollUpdatesOnce(): Promise<void> {
    if (!this.active || this.pollingInFlight || this.status === 'connected') return;
    this.pollingInFlight = true;
    try {
      const payload = await this.fetchUpdates(this.lastServerTime);
      if (payload.server_time) {
        this.lastServerTime = payload.server_time;
      }

      if (Array.isArray(payload.savings)) {
        for (const item of payload.savings) {
          this.emitEvent({ type: 'saving_created', data: item });
        }
      }
      if (Array.isArray(payload.withdrawals)) {
        for (const item of payload.withdrawals) {
          this.emitEvent({ type: 'withdrawal_created', data: item });
        }
      }
      if (Array.isArray(payload.messages)) {
        for (const item of payload.messages) {
          this.emitEvent({ type: 'chat_message_created', data: item });
        }
      }
      if (payload.sent_notifications_count > 0) {
        this.emitEvent({
          type: 'admin_notification_sent',
          data: { count: payload.sent_notifications_count },
        });
      }
      if (typeof payload.unread_count === 'number') {
        this.emitEvent({
          type: 'admin_unread_updated',
          data: {
            unread_count: payload.unread_count,
            unread_messages: payload.unread_messages_count ?? 0,
            open_reset_requests: payload.open_reset_requests ?? 0,
          },
        });
      }
    } catch {
      // Fallback poll failures are ignored; next tick retries.
    } finally {
      this.pollingInFlight = false;
    }
  }

  private connect(): void {
    if (!this.active) return;
    const token = this.getToken();
    if (!token || !token.trim()) {
      this.setStatus('disconnected');
      return;
    }

    this.closeSocket();
    this.setStatus('connecting');

    try {
      const url = buildAdminWsUrl(this.apiBaseUrl, token.trim());
      const socket = this.createWebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.reconnectAttempt = 0;
        this.setStatus('connected');
        this.stopFallbackPolling();
        this.startPingTimer();
      };

      socket.onmessage = (ev) => {
        if (this.ws !== socket) return;
        this.handleMessage(ev.data);
      };

      socket.onerror = () => {
        if (this.ws !== socket) return;
        this.handleDisconnect();
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.handleDisconnect();
      };
    } catch {
      this.handleDisconnect();
    }
  }

  private handleMessage(raw: unknown): void {
    if (typeof raw !== 'string') return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (!parsed || typeof parsed !== 'object') return;

    const record = parsed as Record<string, unknown>;
    const type = typeof record.type === 'string' ? record.type : '';
    if (!type) return;

    const data =
      record.data && typeof record.data === 'object'
        ? (record.data as Record<string, unknown>)
        : {};
    const timestamp = typeof record.timestamp === 'string' ? record.timestamp : undefined;

    if (typeof data.server_time === 'string' && data.server_time) {
      this.lastServerTime = data.server_time;
    } else if (timestamp) {
      this.lastServerTime = timestamp;
    }

    if (type === 'connection_established') {
      this.reconnectAttempt = 0;
      this.setStatus('connected');
      this.stopFallbackPolling();
      return;
    }
    if (type === 'pong') return;

    this.emitEvent({ type, data, timestamp });
  }

  private handleDisconnect(): void {
    this.stopPingTimer();
    this.ws = null;
    this.setStatus('disconnected');
    if (!this.active) return;
    this.startFallbackPolling();
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (!this.active) return;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
    }
    const factor = 2 ** Math.min(this.reconnectAttempt, 10);
    const delay = Math.min(this.initialBackoffMs * factor, this.maxBackoffMs);
    this.reconnectAttempt += 1;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.active) {
        this.connect();
      }
    }, delay);
  }

  private startPingTimer(): void {
    this.stopPingTimer();
    this.pingTimer = setInterval(() => this.sendPing(), this.pingIntervalMs);
  }

  private stopPingTimer(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private sendPing(): void {
    if (!this.ws || this.ws.readyState !== WS_OPEN) return;
    try {
      this.ws.send(JSON.stringify({ type: 'ping' }));
    } catch {
      this.handleDisconnect();
    }
  }

  private startFallbackPolling(): void {
    if (!this.active || this.fallbackTimer !== null) return;
    this.fallbackTimer = setInterval(() => {
      void this.pollUpdatesOnce();
    }, this.fallbackPollIntervalMs);
  }

  private stopFallbackPolling(): void {
    if (this.fallbackTimer !== null) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private closeSocket(): void {
    const socket = this.ws;
    this.ws = null;
    if (!socket) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    try {
      socket.close();
    } catch {
      // Ignore close errors on already-closed sockets
    }
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopFallbackPolling();
    this.stopPingTimer();
  }

  private emitEvent(event: RealtimeEvent): void {
    for (const listener of this.eventListeners) {
      listener(event);
    }
  }

  private setStatus(next: RealtimeConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    for (const listener of this.statusListeners) {
      listener(next);
    }
  }
}

export const adminRealtimeClient = new AdminRealtimeClient();
