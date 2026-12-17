import { describe, expect, it } from 'vitest';
import { resolveDashboardTotals } from '../dashboardBalances';
import type { DashboardStats } from '../../types/dashboardtypes';

describe('resolveDashboardTotals', () => {
  it('prefers authoritative SACCO-wide backend totals over partial member-list snapshots', () => {
    const stats: DashboardStats = {
      total_savings: 80000,
      savings_this_month: 80000,
      withdrawn_this_month: 40000,
      brought_forward: 60000,
      net_this_month: 80000,
      lifetime_savings: 140000,
      total_profit: 5000,
      profit_margin: 18.4,
      active_members: 2,
      new_members_this_month: 1,
      growth_percentage: 20,
    };

    // Simulate a stale/filtered member snapshot missing another admin's members
    const staleSnapshot = {
      monthDeposits: 50000,
      monthWithdrawn: 40000,
      monthNet: 50000,
      broughtForward: 60000,
      lifetimeBalance: 110000,
    };

    const resolved = resolveDashboardTotals(stats, staleSnapshot);
    expect(resolved.savingsThisMonth).toBe(80000);
    expect(resolved.withdrawnThisMonth).toBe(40000);
    expect(resolved.broughtForward).toBe(60000);
    expect(resolved.monthNet).toBe(80000);
    expect(resolved.lifetimeBalance).toBe(140000);
    expect(resolved.broughtForward + resolved.monthNet).toBe(resolved.lifetimeBalance);
  });

  it('falls back to member snapshot when older backend omits lifetime_savings', () => {
    const legacyStats: DashboardStats = {
      total_savings: 50000,
      total_profit: 2000,
      profit_margin: 18.4,
      active_members: 1,
      new_members_this_month: 0,
      growth_percentage: 0,
    };
    const snapshot = {
      monthDeposits: 50000,
      monthWithdrawn: 10000,
      monthNet: 40000,
      broughtForward: 20000,
      lifetimeBalance: 60000,
    };

    const resolved = resolveDashboardTotals(legacyStats, snapshot);
    expect(resolved.savingsThisMonth).toBe(50000);
    expect(resolved.withdrawnThisMonth).toBe(10000);
    expect(resolved.broughtForward).toBe(20000);
    expect(resolved.monthNet).toBe(40000);
    expect(resolved.lifetimeBalance).toBe(60000);
  });
});
