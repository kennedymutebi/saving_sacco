import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { memberCodesService } from '../memberCodesService';

describe('memberCodesService username support', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((key: string) => (key === 'access_token' ? 'fake-jwt-token' : null)),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const mockJsonResponse = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });

  it('preserves username when issuing activation and reset codes', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        mockJsonResponse({
          membership_id: 'MEM001',
          username: 'janedoe',
          activation_code: '482910',
          expires_at: '2026-12-17T10:00:00+00:00',
        })
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          membership_id: 'MEM001',
          username: 'janedoe',
          reset_code: '739204',
          expires_at: '2026-12-16T22:00:00+00:00',
        })
      );

    const activation = await memberCodesService.issueActivationCode(1);
    expect(activation.username).toBe('janedoe');
    expect(activation.activation_code).toBe('482910');

    const reset = await memberCodesService.issueResetCode(1);
    expect(reset.username).toBe('janedoe');
    expect(reset.reset_code).toBe('739204');
  });

  it('preserves username in member directory search and open reset requests', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        mockJsonResponse({
          count: 1,
          results: [
            {
              id: 7,
              membership_id: 'MEM007',
              username: 'briankato',
              full_name: 'Brian Kato',
              collector_name: 'Collector One',
            },
          ],
        })
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          count: 1,
          results: [
            {
              id: 12,
              member_id: 7,
              membership_id: 'MEM007',
              username: 'briankato',
              member_name: 'Brian Kato',
              requested_at: '2026-12-16T19:00:00+00:00',
            },
          ],
        })
      );

    const members = await memberCodesService.searchMembers('briankato');
    expect(members).toHaveLength(1);
    expect(members[0].username).toBe('briankato');

    const requests = await memberCodesService.getResetRequests();
    expect(requests.count).toBe(1);
    expect(requests.results[0].username).toBe('briankato');
  });
});
