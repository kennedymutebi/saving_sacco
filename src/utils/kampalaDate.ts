const KAMPALA_TIMEZONE = 'Africa/Kampala';

/**
 * Returns today's calendar date as 'YYYY-MM-DD' in Africa/Kampala (UTC+3).
 *
 * Avoids the UTC drift bug in `new Date().toISOString().split('T')[0]`, which
 * returns yesterday's date between 00:00 and 02:59 EAT.
 */
export function kampalaTodayISO(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: KAMPALA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Returns the first and last calendar date ('YYYY-MM-DD') of the current
 * Africa/Kampala month, plus 'YYYY-MM'.
 */
export function kampalaCurrentMonthRange(now: Date = new Date()): {
  from: string;
  to: string;
  month: string;
} {
  const today = kampalaTodayISO(now);
  const [yearStr, monthStr] = today.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    from: `${yearStr}-${monthStr}-01`,
    to: `${yearStr}-${monthStr}-${pad(lastDay)}`,
    month: `${yearStr}-${monthStr}`,
  };
}
