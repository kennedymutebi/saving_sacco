import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  AdminRealtimeClient,
  buildAdminWsUrl,
  type AdminUpdatesResponse,
  type RealtimeEvent,
  type WebSocketLike,
} from '../realtimeClient';

class FakeWebSocket implements WebSocketLike {
  readyState = 0;
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  sent: string[] = [];
  closed = false;

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.closed = true;
    this.readyState = 3;
  }

  triggerOpen() {
    this.readyState = 1;
    this.onopen?.(new Event('open'));
  }

  triggerMessage(payload: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
  }

  triggerClose() {
    this.readyState = 3;
    this.onclose?.({} as CloseEvent);
  }
}

describe('buildAdminWsUrl', () => {
  it('converts http and https API base URLs to /ws/realtime/ with token query', () => {
    expect(buildAdminWsUrl('http://localhost:8000', 'jwt-1')).toBe(
      'ws://localhost:8000/ws/realtime/?token=jwt-1'
    );
    expect(buildAdminWsUrl('https://sacco.example.com/', 'jwt-2')).toBe(
      'wss://sacco.example.com/ws/realtime/?token=jwt-2'
    );
  });
});

describe('AdminRealtimeClient', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps one connection, dispatches events, and reconnects with growing backoff on drop', () => {
    const sockets: FakeWebSocket[] = [];
    const urls: string[] = [];
    const events: RealtimeEvent[] = [];

    const client = new AdminRealtimeClient({
      apiBaseUrl: 'http://localhost:8000',
      getToken: () => 'admin-jwt',
      initialBackoffMs: 1000,
      maxBackoffMs: 8000,
      fallbackPollIntervalMs: 60000,
      pingIntervalMs: 60000,
      createWebSocket: (url) => {
        urls.push(url);
        const ws = new FakeWebSocket();
        sockets.push(ws);
        return ws;
      },
    });

    client.subscribe((ev) => events.push(ev));
    client.start();
    client.start(); // idempotent — must keep ONE connection

    expect(sockets).toHaveLength(1);
    expect(urls[0]).toBe('ws://localhost:8000/ws/realtime/?token=admin-jwt');

    sockets[0].triggerOpen();
    expect(client.getStatus()).toBe('connected');

    sockets[0].triggerMessage({
      type: 'connection_established',
      data: { server_time: '2026-12-16T12:00:00+00:00' },
    });
    sockets[0].triggerMessage({
      type: 'chat_message_created',
      data: { id: '42', member_id: 7, sender_role: 'member', text: 'Hi admin' },
    });

    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('chat_message_created');
    expect(events[0].data.text).toBe('Hi admin');

    // First drop -> 1000ms backoff
    sockets[0].triggerClose();
    expect(client.getStatus()).toBe('disconnected');
    vi.advanceTimersByTime(999);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);

    // Second consecutive drop -> 2000ms backoff
    sockets[1].triggerClose();
    vi.advanceTimersByTime(1999);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(3);

    client.stop();
  });

  it('polls updated_since fallback endpoint when disconnected and emits changed records', async () => {
    const queriedSince: Array<string | null> = [];
    const events: RealtimeEvent[] = [];

    const client = new AdminRealtimeClient({
      apiBaseUrl: 'http://localhost:8000',
      getToken: () => 'admin-jwt',
      initialBackoffMs: 60000,
      fallbackPollIntervalMs: 60000,
      createWebSocket: () => {
        throw new Error('offline');
      },
      fetchUpdates: async (since): Promise<AdminUpdatesResponse> => {
        queriedSince.push(since);
        return {
          server_time: '2026-12-16T12:10:00+00:00',
          has_changes: true,
          dashboard_changed: true,
          unread_count: 3,
          unread_messages_count: 2,
          open_reset_requests: 1,
          savings: [{ id: '10', amount: 50000 }],
          withdrawals: [],
          messages: [{ id: '20', member_id: 3, sender_role: 'member', text: 'Ping' }],
          sent_notifications_count: 1,
        };
      },
    });

    client.subscribe((ev) => events.push(ev));
    client.start();
    expect(client.getStatus()).toBe('disconnected');

    await client.pollUpdatesOnce();
    await client.pollUpdatesOnce();

    expect(queriedSince[0]).toBeNull();
    expect(queriedSince[1]).toBe('2026-12-16T12:10:00+00:00');
    expect(events.map((e) => e.type)).toEqual(
      expect.arrayContaining([
        'saving_created',
        'chat_message_created',
        'admin_notification_sent',
        'admin_unread_updated',
      ])
    );

    client.stop();
  });
});
