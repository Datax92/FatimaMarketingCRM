/**
 * The date ranges an export can be cut by — Today, Yesterday, This week, This
 * month, Last month, This year, a picked range, or everything.
 *
 * **Karachi day keys, compared as strings** (`YYYY-MM-DD` sorts as dates), so
 * "today" is the business's today whatever the browser's clock says.
 * Dependency-free so the unit tests run under raw `--experimental-strip-types`.
 */

export const EXPORT_RANGES = ['TODAY', 'YESTERDAY', 'WEEK', 'MONTH', 'LAST_MONTH', 'YEAR', 'CUSTOM', 'ALL'] as const;
export type ExportRange = (typeof EXPORT_RANGES)[number];

export const EXPORT_RANGE_LABELS: Record<ExportRange, string> = {
  TODAY: 'Today',
  YESTERDAY: 'Yesterday',
  WEEK: 'Last 7 days',
  MONTH: 'This month',
  LAST_MONTH: 'Last month',
  YEAR: 'This year',
  CUSTOM: 'Pick dates…',
  ALL: 'Everything',
};

const KARACHI_OFFSET_MS = 5 * 3_600_000;

/** `YYYY-MM-DD` in Karachi (UTC+5, no daylight saving). */
export function dayKeyOf(ms: number): string {
  return new Date(ms + KARACHI_OFFSET_MS).toISOString().slice(0, 10);
}

function shiftDays(dayKey: string, days: number): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * The inclusive day-key bounds of a range. `null` bounds mean open-ended.
 * A custom range with its ends reversed is put the right way round rather than
 * returning nothing.
 */
export function exportBounds(
  range: ExportRange,
  nowMs: number,
  custom?: { from?: string; to?: string }
): { from: string | null; to: string | null } {
  const today = dayKeyOf(nowMs);
  const [y, m] = today.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  switch (range) {
    case 'TODAY':
      return { from: today, to: today };
    case 'YESTERDAY': {
      const day = shiftDays(today, -1);
      return { from: day, to: day };
    }
    case 'WEEK':
      return { from: shiftDays(today, -6), to: today };
    case 'MONTH':
      return { from: `${y}-${pad(m)}-01`, to: today };
    case 'LAST_MONTH': {
      const first = new Date(Date.UTC(y, m - 2, 1));
      const last = new Date(Date.UTC(y, m - 1, 0));
      return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
    }
    case 'YEAR':
      return { from: `${y}-01-01`, to: today };
    case 'CUSTOM': {
      const ok = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
      let from = ok(custom?.from);
      let to = ok(custom?.to);
      if (from && to && from > to) [from, to] = [to, from];
      return { from, to };
    }
    default:
      return { from: null, to: null };
  }
}

/** Whether a moment falls inside the bounds. A missing moment is outside any bounded range. */
export function inBounds(ms: number | null, bounds: { from: string | null; to: string | null }): boolean {
  if (!bounds.from && !bounds.to) return true;
  if (ms === null) return false;
  const key = dayKeyOf(ms);
  if (bounds.from && key < bounds.from) return false;
  if (bounds.to && key > bounds.to) return false;
  return true;
}

/** "1 Dec 2026 – 4 Dec 2026", "4 Dec 2026", or "All dates". */
export function describeBounds(bounds: { from: string | null; to: string | null }): string {
  const fmt = (key: string) => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  };
  if (!bounds.from && !bounds.to) return 'All dates';
  if (bounds.from && bounds.to) return bounds.from === bounds.to ? fmt(bounds.from) : `${fmt(bounds.from)} – ${fmt(bounds.to)}`;
  return bounds.from ? `From ${fmt(bounds.from)}` : `Up to ${fmt(bounds.to!)}`;
}
