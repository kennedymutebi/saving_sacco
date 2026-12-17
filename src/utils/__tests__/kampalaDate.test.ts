import { describe, expect, it } from 'vitest';
import { kampalaCurrentMonthRange, kampalaTodayISO } from '../kampalaDate';

describe('kampalaDate (Africa/Kampala UTC+3 boundaries)', () => {
  it('returns the Kampala date at 00:30 EAT when UTC is still the previous day', () => {
    // 2026-12-16T21:30:00Z == 2026-12-17 00:30 Africa/Kampala
    const at0030EAT = new Date('2026-12-16T21:30:00Z');
    expect(kampalaTodayISO(at0030EAT)).toBe('2026-12-17');
  });

  it('returns the Kampala date at 23:30 EAT', () => {
    // 2026-12-17T20:30:00Z == 2026-12-17 23:30 Africa/Kampala
    const at2330EAT = new Date('2026-12-17T20:30:00Z');
    expect(kampalaTodayISO(at2330EAT)).toBe('2026-12-17');
  });

  it('computes month boundaries across month rollover at 00:30 EAT on the 1st', () => {
    // 2026-11-30T21:30:00Z == 2026-12-01 00:30 Africa/Kampala
    const firstOfDecEAT = new Date('2026-11-30T21:30:00Z');
    expect(kampalaCurrentMonthRange(firstOfDecEAT)).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
      month: '2026-12',
    });
  });
});
