import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { dashboardService } from '../services/dashboardService';
import { collectorSummaryService } from '../services/collectorSummaryService';
import { cyclesService } from '../services/cyclesService';
import { useRealtime } from '../hooks/useRealtime';
import { resolveDashboardTotals } from '../utils/dashboardBalances';
import { viewSavingsService } from '../services/viewSavingsService';
import type {
  DashboardStats, SavingsTrend,
  WeeklyDeposit, RecentTransaction, TopSaver,
} from '../types/dashboardtypes';
import type { CollectorSummary, SummaryPeriod } from '../services/collectorSummaryService';
import { tokens, avatarColor } from '../config/theme';
import BalanceBreakdown, { formatUGX as formatCurrency } from '../components/BalanceBreakdown';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Alert from '@mui/material/Alert';
import Typography from '@mui/material/Typography';
import CircularProgress from '@mui/material/CircularProgress';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Divider from '@mui/material/Divider';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Avatar from '@mui/material/Avatar';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import { TrendingUp, TrendingDown, Refresh } from '@mui/icons-material';
import { AdminNotificationBell } from '../components/AdminNotificationBell';

type DashboardStatsV2 = DashboardStats & {
  savings_this_month?: number;
  lifetime_savings?: number;
  brought_forward?: number;
};

const getInitials = (name: string) =>
  name.split(' ').slice(0, 2).map((n) => n.charAt(0).toUpperCase()).join('');

const formatDate = (dateString: string) =>
  new Date(dateString).toLocaleDateString('en-UG', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

const ChartTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <Box
      sx={{
        background: tokens.color.surface,
        border: `1px solid ${tokens.color.border}`,
        borderRadius: tokens.radius.md,
        p: 1.5,
        boxShadow: tokens.shadow.card,
        minWidth: 140,
      }}
    >
      <Typography sx={{ fontSize: '0.75rem', color: tokens.color.textMuted, mb: 0.5 }}>
        {label}
      </Typography>
      {payload.map((entry: any, i: number) => (
        <Typography key={i} sx={{ fontSize: '0.82rem', fontWeight: 700, color: entry.color }}>
          {entry.name}: {formatCurrency(entry.value)}
        </Typography>
      ))}
    </Box>
  );
};

interface StatCardProps {
  label: string;
  value: string;
  sub: string;
  positive?: boolean;
  gradient?: [string, string];
}
const StatCard = ({ label, value, sub, positive = true, gradient }: StatCardProps) => (
  <Card
    sx={{
      borderRadius: tokens.radius.xl,
      p: 3,
      boxShadow: tokens.shadow.stat,
      background: gradient
        ? `linear-gradient(135deg, ${gradient[0]} 0%, ${gradient[1]} 100%)`
        : tokens.color.surface,
      color: gradient ? '#fff' : tokens.color.textDark,
      position: 'relative',
      overflow: 'hidden',
    }}
  >
    <Box
      sx={{
        position: 'absolute', top: -24, right: -24, width: 96, height: 96, borderRadius: '50%',
        background: gradient ? 'rgba(255,255,255,0.1)' : tokens.color.primaryPale,
        pointerEvents: 'none',
      }}
    />
    <Typography
      sx={{
        fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.8, mb: 1,
        opacity: gradient ? 0.85 : 1,
        color: gradient ? '#fff' : tokens.color.textMuted,
      }}
    >
      {label}
    </Typography>
    <Typography
      sx={{
        fontWeight: 800, fontSize: { xs: '1.5rem', sm: '1.75rem' }, lineHeight: 1.1, mb: 1,
        color: gradient ? '#fff' : tokens.color.textDark, wordBreak: 'break-word',
      }}
    >
      {value}
    </Typography>
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
      {positive ? (
        <TrendingUp sx={{ fontSize: '0.9rem', color: gradient ? 'rgba(255,255,255,0.8)' : tokens.color.success }} />
      ) : (
        <TrendingDown sx={{ fontSize: '0.9rem', color: gradient ? 'rgba(255,255,255,0.8)' : tokens.color.danger }} />
      )}
      <Typography
        sx={{
          fontSize: '0.78rem', fontWeight: 600,
          color: gradient ? 'rgba(255,255,255,0.85)' : positive ? tokens.color.success : tokens.color.danger,
        }}
      >
        {sub}
      </Typography>
    </Box>
  </Card>
);

const SectionPaper = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Paper
    sx={{
      borderRadius: tokens.radius.xxl,
      boxShadow: tokens.shadow.card,
      overflow: 'hidden',
      background: tokens.color.surface,
    }}
  >
    <Box sx={{ px: 3, py: 2, borderBottom: `1px solid ${tokens.color.border}`, background: tokens.color.surfaceAlt }}>
      <Typography sx={{ fontWeight: 700, fontSize: '1rem', color: tokens.color.textDark, fontFamily: tokens.font.base }}>
        {title}
      </Typography>
    </Box>
    <Box sx={{ p: { xs: 2, sm: 3 } }}>{children}</Box>
  </Paper>
);

interface BalanceModel {
  // Deposits / withdrawn for the month come from the collector summary.
  // They are display-only and may be null if that request failed.
  monthDeposits: number | null;
  monthWithdrawn: number | null;
  // These three ALWAYS come from the same members snapshot, so
  // broughtForward + monthNet === lifetimeBalance.
  monthNet: number;
  broughtForward: number;
  lifetimeBalance: number;
}

const ZERO_OVERALL = { total_saved: 0, total_withdrawn: 0, net_balance: 0, total_profit: 0, members_count: 0, entries_count: 0 };

// Same normalization the (correct) Member Savings page uses — pulls
// brought_forward straight off each member record instead of deriving
// it by subtracting two independently-fetched aggregates.
const toNum = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

// How long the tab must have been hidden before coming back triggers a refresh.
const REFRESH_AFTER_HIDDEN_MS = 60000;
// Wait this long after a 'savings-updated' event so many quick events = 1 refresh.
const SAVINGS_UPDATED_DEBOUNCE_MS = 2000;

const SavingsDashboard = () => {
  const [stats, setStats] = useState<DashboardStatsV2 | null>(null);
  const [savingsTrendData, setSavingsTrendData] = useState<SavingsTrend[]>([]);
  const [weeklyDeposits, setWeeklyDeposits] = useState<WeeklyDeposit[]>([]);
  const [recentTransactions, setRecentTransactions] = useState<RecentTransaction[]>([]);
  const [topSavers, setTopSavers] = useState<TopSaver[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Error from a background refresh. The old data stays on screen.
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const [activeCycleId, setActiveCycleId] = useState<string | null>(null);

  const [balances, setBalances] = useState<BalanceModel | null>(null);
  const [balancesLoading, setBalancesLoading] = useState(false);

  const [collectorPeriod, setCollectorPeriod] = useState<'today' | 'cycle'>('today');
  const [collectorSummaries, setCollectorSummaries] = useState<CollectorSummary[]>([]);
  const [collectorOverall, setCollectorOverall] = useState(ZERO_OVERALL);
  const [collectorLoading, setCollectorLoading] = useState(false);
  const [collectorError, setCollectorError] = useState<string | null>(null);

  // ---- refs used to keep async work safe -------------------------------
  // Request counters: when a newer request starts, answers of older requests are ignored.
  const allDataReqRef = useRef(0);
  const balancesReqRef = useRef(0);
  const collectorReqRef = useRef(0);
  // True once the dashboard has shown real data at least once.
  const hasDataRef = useRef(false);
  // Last cycle id we successfully got (used if the cycle request fails later).
  const activeCycleIdRef = useRef<string | null>(null);
  // Latest selected period, readable from long-lived listeners.
  const collectorPeriodRef = useRef(collectorPeriod);
  collectorPeriodRef.current = collectorPeriod;
  // Refresh control.
  const refreshTimerRef = useRef<number | null>(null);
  const refreshInFlightRef = useRef(false);
  const refreshQueuedRef = useRef(false);
  const refreshAllRef = useRef<() => Promise<void>>(async () => {});
  const hiddenAtRef = useRef<number | null>(null);

  const fetchAllData = useCallback(async () => {
    const myId = ++allDataReqRef.current;
    // Full-page spinner only on the very first load (or a manual retry with no data).
    if (!hasDataRef.current) {
      setLoading(true);
      setError(null);
    }
    try {
      const data = await dashboardService.getAllDashboardData();
      if (myId !== allDataReqRef.current) return; // a newer request is running, ignore this old answer
      setStats(data.stats as DashboardStatsV2);
      setSavingsTrendData(data.trends);
      setWeeklyDeposits(data.weeklyDeposits);
      setRecentTransactions(data.transactions);
      setTopSavers(data.topSavers);
      hasDataRef.current = true;
      setError(null);
      setRefreshError(null);
    } catch (err) {
      if (myId !== allDataReqRef.current) return;
      const message = err instanceof Error ? err.message : 'Failed to fetch dashboard data';
      if (hasDataRef.current) {
        // Background refresh failed: keep showing the last good data.
        console.error('Dashboard refresh failed', err);
        setRefreshError(message);
      } else {
        setError(message);
      }
    } finally {
      if (myId === allDataReqRef.current) setLoading(false);
    }
  }, []);

  const fetchActiveCycleId = useCallback(async (): Promise<string | null> => {
    try {
      const cycle = await cyclesService.getActiveCycle();
      activeCycleIdRef.current = cycle.id;
      setActiveCycleId(cycle.id);
      return cycle.id;
    } catch (err) {
      console.error('Failed to fetch active cycle', err);
      // Do NOT reset to null: a single failed request must not turn the
      // month figures into zeros. Keep the last known cycle.
      return activeCycleIdRef.current;
    }
  }, []);

  // brought_forward is summed directly off each member record — the same
  // source ViewSavingsPage uses and reconciles correctly. monthNet and the
  // lifetime balance now come from that SAME snapshot, so the three numbers
  // always add up (brought forward + this month = total).
  const fetchBalances = useCallback(async (cycleId: string | null) => {
    if (!cycleId) {
      // No known cycle: nothing to show here, the page falls back to `stats`.
      return;
    }
    const myId = ++balancesReqRef.current;
    try {
      setBalancesLoading(true);
      const [membersRes, cycleRes] = await Promise.allSettled([
        viewSavingsService.getMembersWithSavings(),
        collectorSummaryService.getAllCollectorsSummary({ type: 'cycle', cycleId }),
      ]);
      if (myId !== balancesReqRef.current) return; // stale answer

      if (membersRes.status === 'rejected') throw membersRes.reason;
      const membersData: any = membersRes.value;

      const raw: any[] = Array.isArray(membersData)
        ? membersData
        : membersData?.members || membersData?.results || membersData?.data || [];

      let bfSum = 0;
      let monthNetSum = 0;
      let reportedTotalSum = 0;
      for (const m of raw) {
        const bf = m.brought_forward ?? m.carry_forward;
        const thisMonth = toNum(
          m.this_month ?? m.balance_this_month ?? m.balance ??
          (toNum(m.total_savings) - toNum(m.total_withdrawn))
        );
        const explicitTotal = m.total_balance ?? m.net_balance_lifetime ?? m.lifetime_balance;
        const bfNum = bf != null ? toNum(bf) : (explicitTotal != null ? toNum(explicitTotal) - thisMonth : 0);
        const totalNum = explicitTotal != null ? toNum(explicitTotal) : bfNum + thisMonth;
        bfSum += bfNum;
        monthNetSum += thisMonth;
        reportedTotalSum += totalNum;
      }

      // Always add up by construction.
      const lifetimeBalance = bfSum + monthNetSum;
      if (Math.abs(lifetimeBalance - reportedTotalSum) > 1) {
        console.warn('[Dashboard] member totals do not match brought_forward + this_month', {
          broughtForward: bfSum,
          monthNet: monthNetSum,
          sumOfParts: lifetimeBalance,
          reportedTotal: reportedTotalSum,
        });
      }

      setBalances((prev) => ({
        monthDeposits: cycleRes.status === 'fulfilled'
          ? cycleRes.value.overall.total_saved
          : prev?.monthDeposits ?? null,
        monthWithdrawn: cycleRes.status === 'fulfilled'
          ? cycleRes.value.overall.total_withdrawn
          : prev?.monthWithdrawn ?? null,
        monthNet: monthNetSum,
        broughtForward: bfSum,
        lifetimeBalance,
      }));
    } catch (err) {
      // Keep the previous balances instead of wiping them.
      console.error('Failed to fetch balance breakdown', err);
    } finally {
      if (myId === balancesReqRef.current) setBalancesLoading(false);
    }
  }, []);

  const fetchCollectorSummaries = useCallback(async (
    periodType: 'today' | 'cycle',
    cycleId: string | null,
  ) => {
    const myId = ++collectorReqRef.current;
    try {
      setCollectorLoading(true);
      setCollectorError(null);

      let period: SummaryPeriod;
      if (periodType === 'today') {
        period = { type: 'today' };
      } else {
        if (!cycleId) {
          setCollectorSummaries([]);
          setCollectorOverall(ZERO_OVERALL);
          return;
        }
        period = { type: 'cycle', cycleId };
      }

      const { collectors, overall } = await collectorSummaryService.getAllCollectorsSummary(period);
      if (myId !== collectorReqRef.current) return; // user switched tab or a newer request started
      setCollectorSummaries(collectors);
      setCollectorOverall(overall);
    } catch (err) {
      if (myId !== collectorReqRef.current) return;
      setCollectorError(err instanceof Error ? err.message : 'Failed to fetch collector summaries');
    } finally {
      if (myId === collectorReqRef.current) setCollectorLoading(false);
    }
  }, []);

  // Wait a little, then refresh once. Many calls in a short time = one refresh.
  const scheduleRefresh = useCallback((delayMs: number) => {
    if (refreshTimerRef.current !== null) window.clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      refreshAllRef.current();
    }, delayMs);
  }, []);

  // Only one full refresh runs at a time. If another is asked for while one
  // is running, it is queued and runs once after the current one finishes.
  const refreshAll = useCallback(async () => {
    if (refreshInFlightRef.current) {
      refreshQueuedRef.current = true;
      return;
    }
    refreshInFlightRef.current = true;
    try {
      await Promise.allSettled([
        fetchAllData(),
        (async () => {
          const cycleId = await fetchActiveCycleId();
          await Promise.allSettled([
            fetchBalances(cycleId),
            fetchCollectorSummaries(collectorPeriodRef.current, cycleId),
          ]);
        })(),
      ]);
    } finally {
      refreshInFlightRef.current = false;
      if (refreshQueuedRef.current) {
        refreshQueuedRef.current = false;
        scheduleRefresh(500);
      }
    }
  }, [fetchActiveCycleId, fetchAllData, fetchBalances, fetchCollectorSummaries, scheduleRefresh]);

  useEffect(() => {
    refreshAllRef.current = refreshAll;
  }, [refreshAll]);

  // First load.
  useEffect(() => {
    fetchAllData();
    (async () => {
      const cycleId = await fetchActiveCycleId();
      fetchBalances(cycleId);
    })();
  }, [fetchActiveCycleId, fetchAllData, fetchBalances]);

  // Collector table. For 'today' and 'all_time' the cycle id is not needed, so
  // the cycle id arriving must not trigger a second identical fetch.
  const cycleKey = collectorPeriod === 'cycle' ? activeCycleId : null;
  useEffect(() => {
    fetchCollectorSummaries(collectorPeriod, cycleKey);
  }, [collectorPeriod, cycleKey, fetchCollectorSummaries]);

  // Live updates over WebSocket (or updated_since fallback) without page refresh.
  useRealtime((event) => {
    if (event.type === 'saving_created' || event.type === 'withdrawal_created') {
      const d = event.data;
      const rawId = String(d.id ?? '');
      const amount = toNum(d.amount);
      const isWithdrawal = event.type === 'withdrawal_created';
      const txId = rawId ? `${isWithdrawal ? 'withdrawal' : 'deposit'}-${rawId}` : '';
      const fullName = String(d.member_name ?? '').trim();
      const [firstName = 'Member', ...rest] = fullName.split(/\s+/);
      const lastName = rest.join(' ');
      if (txId && amount > 0) {
        const incoming: RecentTransaction = {
          id: txId,
          member: { first_name: firstName, last_name: lastName },
          type: isWithdrawal ? 'Withdrawal' : 'Deposit',
          amount,
          status: 'completed',
          date:
            typeof d.date === 'string' && d.date
              ? d.date
              : new Date().toISOString().slice(0, 10),
          created_at: event.timestamp ?? new Date().toISOString(),
          comment: typeof d.reason === 'string' ? d.reason : '',
        };
        setRecentTransactions((prev) => {
          if (prev.some((t) => t.id && t.id === incoming.id)) return prev;
          return [incoming, ...prev].slice(0, 10);
        });
      }
      scheduleRefresh(250);
      return;
    }

    if (
      event.type === 'saving_updated' ||
      event.type === 'saving_deleted' ||
      event.type === 'cycle_updated'
    ) {
      scheduleRefresh(250);
    }
  });

  // Refresh when savings change, or when the tab comes back after a while.
  // Registered once; uses refs so it never needs to be re-registered.
  useEffect(() => {
    const onSavingsUpdated = () => scheduleRefresh(SAVINGS_UPDATED_DEBOUNCE_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
        return;
      }
      const hiddenFor = hiddenAtRef.current ? Date.now() - hiddenAtRef.current : 0;
      hiddenAtRef.current = null;
      if (hiddenFor > REFRESH_AFTER_HIDDEN_MS) scheduleRefresh(500);
    };
    window.addEventListener('savings-updated', onSavingsUpdated);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('savings-updated', onSavingsUpdated);
      document.removeEventListener('visibilitychange', onVisibility);
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    };
  }, [scheduleRefresh]);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', height: '70vh', justifyContent: 'center', alignItems: 'center', background: tokens.color.bg }}>
        <CircularProgress size={48} thickness={4} sx={{ color: tokens.color.primary }} />
        <Typography sx={{ mt: 2.5, color: tokens.color.textMid, fontWeight: 600, fontSize: '1rem' }}>
          Loading dashboard…
        </Typography>
      </Box>
    );
  }

  if (error) {
    return (
      <Box sx={{ p: { xs: 2, sm: 4 }, maxWidth: 640, mx: 'auto', background: tokens.color.bg, minHeight: '100vh' }}>
        <Alert severity="error" sx={{ mb: 3, borderRadius: tokens.radius.md }}>
          <Typography fontWeight={700} mb={0.5}>Error</Typography>
          {error}
        </Alert>
        <Typography sx={{ color: tokens.color.textMid, mb: 2 }}>
          Make sure you're logged in and the API server is running.
        </Typography>
        <Button
          onClick={fetchAllData}
          startIcon={<Refresh />}
          sx={{
            bgcolor: tokens.color.primary, color: '#fff', px: 3, py: 1, borderRadius: tokens.radius.md,
            fontWeight: 600, textTransform: 'none', '&:hover': { bgcolor: tokens.color.secondary }, boxShadow: 'none',
          }}
        >
          Retry
        </Button>
      </Box>
    );
  }

  if (!stats) {
    return (
      <Box sx={{ p: { xs: 2, sm: 4 }, background: tokens.color.bg, minHeight: '100vh' }}>
        <Alert severity="warning" sx={{ borderRadius: tokens.radius.md }}>
          No dashboard data available so load again
        </Alert>
      </Box>
    );
  }

  const {
    savingsThisMonth,
    withdrawnThisMonth,
    broughtForward,
    monthNet,
    lifetimeBalance,
  } = resolveDashboardTotals(stats, balances);
  const totalProfit = stats.total_profit;

  const refreshNow = () => {
    refreshAll();
  };

  return (
    <Box sx={{ background: tokens.color.bg, minHeight: '100vh', width: '100%', overflowX: 'hidden', fontFamily: tokens.font.base, boxSizing: 'border-box' }}>
      <Box
        sx={{
          background: tokens.color.surface, borderBottom: `1px solid ${tokens.color.border}`,
          px: { xs: 2, md: 4 }, py: 1.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          position: 'sticky', top: 0, zIndex: 100, boxShadow: '0 1px 4px rgba(45,106,79,0.06)',
        }}
      >
        <Box>
          <Typography sx={{ fontWeight: 700, fontSize: '1.15rem', color: tokens.color.textDark, lineHeight: 1.2 }}>
            Savings Overview
          </Typography>
          {stats.current_cycle && (
            <Typography sx={{ fontSize: '0.72rem', color: tokens.color.textMuted }}>
              {stats.current_cycle.name}
            </Typography>
          )}
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Button
            onClick={refreshNow}
            startIcon={<Refresh sx={{ fontSize: '0.9rem' }} />}
            size="small"
            sx={{
              color: tokens.color.primary, textTransform: 'none', fontWeight: 600, fontSize: '0.78rem',
              borderRadius: tokens.radius.md, '&:hover': { bgcolor: tokens.color.primaryPale },
            }}
          >
            Refresh
          </Button>
          <AdminNotificationBell />
        </Box>
      </Box>

      <Box sx={{ px: { xs: 2, sm: 3, md: 4 }, py: 3, maxWidth: '100%', boxSizing: 'border-box', overflowX: 'hidden' }}>
        {refreshError && (
          <Alert
            severity="warning"
            onClose={() => setRefreshError(null)}
            sx={{ mb: 2, borderRadius: tokens.radius.md }}
          >
            Couldn't refresh the latest data. Showing the last loaded values.
          </Alert>
        )}

        <Card
          sx={{
            borderRadius: tokens.radius.xl,
            background: `linear-gradient(135deg, ${tokens.color.primary} 0%, ${tokens.color.primaryLight} 100%)`,
            p: 3, mb: 3, boxShadow: tokens.shadow.elevated, color: '#fff', position: 'relative', overflow: 'hidden',
          }}
        >
          <Box sx={{ position: 'absolute', top: -30, right: -30, width: 140, height: 140, borderRadius: '50%', background: 'rgba(255,255,255,0.07)', pointerEvents: 'none' }} />
          <Box sx={{ position: 'absolute', bottom: -20, left: '40%', width: 80, height: 80, borderRadius: '50%', background: 'rgba(255,255,255,0.05)', pointerEvents: 'none' }} />

          <Chip label="Current Month" size="small" sx={{ bgcolor: 'rgba(255,255,255,0.2)', color: '#fff', fontWeight: 600, fontSize: '0.72rem', mb: 1.5 }} />
          <Typography sx={{ fontSize: '0.72rem', opacity: 0.8, textTransform: 'uppercase', letterSpacing: 1, mb: 0.5 }}>
            Savings This Month
          </Typography>
          <Typography sx={{ fontWeight: 800, fontSize: { xs: '2rem', sm: '2.6rem' }, lineHeight: 1.05, mb: 0.5 }}>
            {balancesLoading && !stats.savings_this_month
              ? <CircularProgress size={28} sx={{ color: '#fff' }} />
              : formatCurrency(savingsThisMonth)}
          </Typography>
          <Typography sx={{ fontSize: '0.8rem', opacity: 0.85, mb: 0.75 }}>
            Deposits received this month
            {withdrawnThisMonth != null ? ` · ${formatCurrency(withdrawnThisMonth)} withdrawn` : ''}
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
            {stats.growth_percentage >= 0
              ? <TrendingUp sx={{ fontSize: '1rem', opacity: 0.9 }} />
              : <TrendingDown sx={{ fontSize: '1rem', opacity: 0.9 }} />}
            <Typography sx={{ fontSize: '0.85rem', fontWeight: 600, opacity: 0.9 }}>
              {stats.growth_percentage >= 0 ? '+' : ''}{stats.growth_percentage}% vs last month
            </Typography>
          </Box>
        </Card>

        <Box sx={{ mb: 3 }}>
          <Typography sx={{ fontWeight: 700, fontSize: '0.95rem', color: tokens.color.textDark, mb: 1.25 }}>
            SACCO balance
          </Typography>
          <BalanceBreakdown
            broughtForward={broughtForward}
            thisMonth={monthNet}
            total={lifetimeBalance}
            loading={balancesLoading && !balances}
          />
        </Box>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' },
            gap: { xs: 2, sm: 2.5 }, mb: 3,
          }}
        >
          <StatCard
            label="Total Savings"
            value={formatCurrency(lifetimeBalance)}
            sub="Lifetime, all months"
            positive
            gradient={[tokens.color.primary, tokens.color.accent]}
          />
          <StatCard
            label="Total Profit"
            value={formatCurrency(totalProfit)}
            sub="Monthly fees collected this month"
            positive
          />
          <StatCard
            label="Active Members"
            value={String(stats.active_members)}
            sub={`+${stats.new_members_this_month} new this month`}
            positive
          />
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, 1fr)' }, gap: { xs: 2, sm: 2.5 }, mb: 3 }}>
          <SectionPaper title="Savings & Profit Trend">
            {savingsTrendData.length > 0 ? (
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={savingsTrendData} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gSavings" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={tokens.color.primary} stopOpacity={0.7} />
                      <stop offset="95%" stopColor={tokens.color.primary} stopOpacity={0.05} />
                    </linearGradient>
                    <linearGradient id="gProfit" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={tokens.color.primaryLight} stopOpacity={0.7} />
                      <stop offset="95%" stopColor={tokens.color.primaryLight} stopOpacity={0.05} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="month" stroke={tokens.color.textMuted} tick={{ fontSize: 11, fill: tokens.color.textMuted }} axisLine={false} tickLine={false} />
                  <YAxis stroke={tokens.color.textMuted} tick={{ fontSize: 10, fill: tokens.color.textMuted }} axisLine={false} tickLine={false} width={60} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: '0.78rem', color: tokens.color.textMid, paddingTop: 12 }} />
                  <Area type="monotone" dataKey="savings" stroke={tokens.color.primary} strokeWidth={2.5} fill="url(#gSavings)" name="Savings (month-end balance)" />
                  <Area type="monotone" dataKey="profit" stroke={tokens.color.primaryLight} strokeWidth={2.5} fill="url(#gProfit)" name="Monthly fees" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <Typography sx={{ color: tokens.color.textMuted }}>No trend data available</Typography>
              </Box>
            )}
          </SectionPaper>

          <SectionPaper title="Weekly Deposit Activity">
            {weeklyDeposits.length > 0 ? (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={weeklyDeposits} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                  <XAxis dataKey="day" stroke={tokens.color.textMuted} tick={{ fontSize: 11, fill: tokens.color.textMuted }} axisLine={false} tickLine={false} />
                  <YAxis stroke={tokens.color.textMuted} tick={{ fontSize: 10, fill: tokens.color.textMuted }} axisLine={false} tickLine={false} width={60} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar dataKey="amount" fill={tokens.color.primaryLight} radius={[8, 8, 0, 0]} name="Deposits" maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <Typography sx={{ color: tokens.color.textMuted }}>No deposit data available</Typography>
              </Box>
            )}
          </SectionPaper>
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, 1fr)' }, gap: { xs: 2, sm: 2.5 }, mb: 3 }}>
          <SectionPaper title="Recent Transactions (This Month)">
            {recentTransactions.length > 0 ? (
              <TableContainer sx={{ overflowX: 'hidden', width: '100%' }}>
                <Table sx={{ tableLayout: 'fixed', width: '100%' }} size="small">
                  <TableHead>
                    <TableRow sx={{ background: tokens.color.surfaceAlt }}>
                      {[
                        { label: 'Member', width: '50%' },
                        { label: 'Amount', width: '30%' },
                        { label: 'Date', width: '20%', hideXs: true },
                      ].map((h) => (
                        <TableCell
                          key={h.label}
                          sx={{
                            width: h.width, fontWeight: 700, fontSize: '0.72rem', textTransform: 'uppercase',
                            letterSpacing: 0.5, color: tokens.color.textMuted,
                            borderBottom: `2px solid ${tokens.color.border}`, py: 1.25,
                            display: h.hideXs ? { xs: 'none', sm: 'table-cell' } : undefined,
                          }}
                        >
                          {h.label}
                        </TableCell>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {recentTransactions.map((tx, idx) => {
                      const isWithdrawal = tx.type?.toLowerCase() === 'withdrawal';
                      return (
                      <TableRow
                        key={tx.id ?? idx}
                        sx={{
                          background: idx % 2 === 0 ? tokens.color.surface : tokens.color.surfaceAlt,
                          '&:hover': { background: tokens.color.primaryPale }, transition: 'background 0.15s',
                        }}
                      >
                        <TableCell sx={{ py: 1.25, overflow: 'hidden' }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
                            <Avatar sx={{ bgcolor: avatarColor(idx), width: 30, height: 30, fontSize: '0.7rem', fontWeight: 700, flexShrink: 0 }}>
                              {getInitials(`${tx.member.first_name} ${tx.member.last_name}`)}
                            </Avatar>
                            <Box sx={{ minWidth: 0 }}>
                              <Typography sx={{ fontSize: '0.82rem', fontWeight: 600, color: tokens.color.textDark, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {tx.member.first_name} {tx.member.last_name}
                              </Typography>
                              <Typography sx={{ fontSize: '0.68rem', fontWeight: 600, color: isWithdrawal ? tokens.color.danger : tokens.color.textMuted }}>
                                {isWithdrawal ? 'Withdrawal' : 'Deposit'}
                              </Typography>
                            </Box>
                          </Box>
                        </TableCell>
                        <TableCell sx={{ py: 1.25 }}>
                          <Typography sx={{ fontSize: '0.82rem', fontWeight: 700, color: isWithdrawal ? tokens.color.danger : tokens.color.success, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {isWithdrawal ? `-${formatCurrency(tx.amount)}` : formatCurrency(tx.amount)}
                          </Typography>
                        </TableCell>
                        <TableCell sx={{ py: 1.25, fontSize: '0.78rem', color: tokens.color.textMuted, display: { xs: 'none', sm: 'table-cell' }, whiteSpace: 'nowrap' }}>
                          {formatDate(tx.date)}
                        </TableCell>
                      </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : (
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <Typography sx={{ color: tokens.color.textMuted }}>No recent transactions</Typography>
              </Box>
            )}
          </SectionPaper>

          <SectionPaper title="Top Savers">
            {topSavers.length > 0 ? (
              <Box>
                {topSavers.map((saver, idx) => (
                  <Box key={idx}>
                    <Box
                      sx={{
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 1.75, px: 0.5,
                        borderRadius: tokens.radius.md, '&:hover': { background: tokens.color.primaryPale }, transition: 'background 0.15s',
                      }}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
                        <Box
                          sx={{
                            width: 34, height: 34, borderRadius: '50%',
                            bgcolor: idx === 0 ? tokens.color.gold : idx === 1 ? tokens.color.silver : idx === 2 ? tokens.color.bronze : tokens.color.primaryPale,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontWeight: 800, fontSize: '0.85rem', color: idx < 3 ? '#fff' : tokens.color.primary, flexShrink: 0,
                          }}
                        >
                          {idx + 1}
                        </Box>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography sx={{ fontWeight: 600, fontSize: '0.875rem', color: tokens.color.textDark, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {saver.name}
                          </Typography>
                          <Typography sx={{ fontSize: '0.72rem', color: tokens.color.textMuted }}>
                            Rank #{saver.rank}
                          </Typography>
                        </Box>
                      </Box>
                      <Typography sx={{ fontWeight: 700, fontSize: '0.875rem', color: tokens.color.primary, flexShrink: 0, ml: 1 }}>
                        {formatCurrency(saver.total_savings)}
                      </Typography>
                    </Box>
                    {idx < topSavers.length - 1 && <Divider sx={{ borderColor: tokens.color.border }} />}
                  </Box>
                ))}
              </Box>
            ) : (
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <Typography sx={{ color: tokens.color.textMuted }}>No top savers data</Typography>
              </Box>
            )}
          </SectionPaper>
        </Box>

        <SectionPaper title="Collector Performance">
          <Box sx={{ display: 'flex', gap: 1, mb: 2.5, flexWrap: 'wrap' }}>
            {([
              { key: 'today', label: 'Today' },
              { key: 'cycle', label: 'This Month' },
            ] as const).map((opt) => (
              <Button
                key={opt.key}
                onClick={() => setCollectorPeriod(opt.key)}
                size="small"
                sx={{
                  textTransform: 'none', fontWeight: 700, fontSize: '0.8rem', borderRadius: tokens.radius.md, px: 2,
                  bgcolor: collectorPeriod === opt.key ? tokens.color.primary : tokens.color.surfaceAlt,
                  color: collectorPeriod === opt.key ? '#fff' : tokens.color.textMid,
                  '&:hover': { bgcolor: collectorPeriod === opt.key ? tokens.color.secondary : tokens.color.primaryPale },
                }}
              >
                {opt.label}
              </Button>
            ))}
          </Box>

          {collectorError && (
            <Alert severity="error" sx={{ mb: 2, borderRadius: tokens.radius.md, fontSize: '0.85rem' }}>
              {collectorError}
            </Alert>
          )}

          {collectorLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 5 }}>
              <CircularProgress size={32} sx={{ color: tokens.color.primary }} />
            </Box>
          ) : (
            <>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(3, 1fr)' }, gap: 1.5, mb: 3 }}>
                {[
                  { label: 'Total Collected', value: formatCurrency(collectorOverall.total_saved), color: tokens.color.success },
                  { label: 'Total Withdrawn', value: formatCurrency(collectorOverall.total_withdrawn), color: tokens.color.danger },
                  { label: 'Members', value: String(collectorOverall.members_count), color: tokens.color.textDark },
                ].map((stat) => (
                  <Box key={stat.label} sx={{ p: 1.75, borderRadius: tokens.radius.md, bgcolor: tokens.color.surfaceAlt, border: `1px solid ${tokens.color.border}` }}>
                    <Typography sx={{ fontSize: '0.68rem', color: tokens.color.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, mb: 0.5 }}>
                      {stat.label}
                    </Typography>
                    <Typography sx={{ fontWeight: 800, fontSize: '1.1rem', color: stat.color, wordBreak: 'break-word' }}>
                      {stat.value}
                    </Typography>
                  </Box>
                ))}
              </Box>

              {collectorSummaries.length === 0 ? (
                <Box sx={{ textAlign: 'center', py: 5 }}>
                  <Typography sx={{ color: tokens.color.textMuted }}>No collectors found</Typography>
                </Box>
              ) : (
                <TableContainer sx={{ overflowX: 'auto', width: '100%' }}>
                  <Table sx={{ minWidth: 560 }} size="small">
                    <TableHead>
                      <TableRow sx={{ background: tokens.color.surfaceAlt }}>
                        {['Collector', 'Collected', 'Withdrawn', 'Profit', 'Members', 'Entries'].map((h) => (
                          <TableCell
                            key={h}
                            align={h === 'Collector' ? 'left' : 'right'}
                            sx={{ fontWeight: 700, fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: 0.5, color: tokens.color.textMuted, borderBottom: `2px solid ${tokens.color.border}`, py: 1.25 }}
                          >
                            {h}
                          </TableCell>
                        ))}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {collectorSummaries.map((c, idx) => (
                        <TableRow key={c.collector.id} sx={{ background: idx % 2 === 0 ? tokens.color.surface : tokens.color.surfaceAlt, '&:hover': { background: tokens.color.primaryPale } }}>
                          <TableCell sx={{ py: 1.25 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                              <Avatar sx={{ bgcolor: avatarColor(idx), width: 28, height: 28, fontSize: '0.7rem', fontWeight: 700 }}>
                                {getInitials(c.collector.name)}
                              </Avatar>
                              <Typography sx={{ fontSize: '0.82rem', fontWeight: 600, color: tokens.color.textDark, whiteSpace: 'nowrap' }}>
                                {c.collector.name}
                              </Typography>
                            </Box>
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1.25 }}>
                            <Typography sx={{ fontSize: '0.82rem', fontWeight: 700, color: tokens.color.success, whiteSpace: 'nowrap' }}>{formatCurrency(c.total_saved)}</Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1.25 }}>
                            <Typography sx={{ fontSize: '0.82rem', fontWeight: 700, color: tokens.color.danger, whiteSpace: 'nowrap' }}>{formatCurrency(c.total_withdrawn)}</Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1.25 }}>
                            <Typography sx={{ fontSize: '0.82rem', fontWeight: 700, color: tokens.color.primary, whiteSpace: 'nowrap' }}>{formatCurrency(c.total_profit)}</Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ py: 1.25, fontSize: '0.8rem', color: tokens.color.textMid }}>{c.members_count}</TableCell>
                          <TableCell align="right" sx={{ py: 1.25, fontSize: '0.8rem', color: tokens.color.textMid }}>{c.entries_count}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </>
          )}
        </SectionPaper>
      </Box>
    </Box>
  );
};

export default SavingsDashboard;