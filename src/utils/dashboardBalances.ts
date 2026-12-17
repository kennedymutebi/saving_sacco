import type { DashboardStats } from '../types/dashboardtypes';

export interface MemberBalanceSnapshot {
  monthDeposits: number | null;
  monthWithdrawn: number | null;
  monthNet: number;
  broughtForward: number;
  lifetimeBalance: number;
}

export interface ResolvedDashboardTotals {
  savingsThisMonth: number;
  withdrawnThisMonth: number | null;
  broughtForward: number;
  monthNet: number;
  lifetimeBalance: number;
}

/**
 * Resolves dashboard balance figures from a single consistent source.
 *
 * Prefers the backend's SACCO-wide totals on `/api/dashboard/stats/`
 * (`lifetime_savings`, `brought_forward`, `net_this_month`, `savings_this_month`,
 * `withdrawn_this_month`) because they sum EVERY real savings and withdrawal
 * record across all members without per-admin or collector filtering or cache lag.
 */
export function resolveDashboardTotals(
  stats: DashboardStats,
  balances: MemberBalanceSnapshot | null
): ResolvedDashboardTotals {
  const savingsThisMonth =
    stats.savings_this_month ?? balances?.monthDeposits ?? stats.total_savings ?? 0;
  const withdrawnThisMonth =
    stats.withdrawn_this_month ?? balances?.monthWithdrawn ?? null;

  if (stats.lifetime_savings != null && stats.brought_forward != null) {
    const broughtForward = stats.brought_forward;
    const monthNet =
      stats.net_this_month != null
        ? stats.net_this_month
        : stats.lifetime_savings - broughtForward;
    const lifetimeBalance = broughtForward + monthNet;
    return {
      savingsThisMonth,
      withdrawnThisMonth,
      broughtForward,
      monthNet,
      lifetimeBalance,
    };
  }

  if (balances) {
    return {
      savingsThisMonth,
      withdrawnThisMonth,
      broughtForward: balances.broughtForward,
      monthNet: balances.monthNet,
      lifetimeBalance: balances.lifetimeBalance,
    };
  }

  const lifetimeBalance = stats.total_savings ?? 0;
  return {
    savingsThisMonth,
    withdrawnThisMonth,
    broughtForward: 0,
    monthNet: lifetimeBalance,
    lifetimeBalance,
  };
}
