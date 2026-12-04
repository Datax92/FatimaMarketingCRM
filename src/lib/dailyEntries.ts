/**
 * Daily Entries (owner, 2026-12-04) — the office's day sheet: one row per file
 * that moved, with what came in, what went out, and the profit.
 *
 * The columns are the business's to name. Each has a **permanent key** and an
 * editable **label**, exactly like a Data Bank folder's fields: renaming
 * "Society" to "Scheme" changes the heading, never the data under it. Columns
 * can be added; the built-in ones can be renamed or hidden, never deleted,
 * because Received / Sent / Profit are what the totals are made of.
 *
 * The serial number is the row's place in the list, not stored — a stored one
 * would have gaps after every delete. Profit is always Received − Sent and is
 * never typed.
 *
 * Dependency-free so the unit tests run under raw `--experimental-strip-types`.
 */

export type DailyColumnType = 'text' | 'number' | 'money';

export interface DailyColumn {
  key: string;
  label: string;
  type: DailyColumnType;
  builtin?: boolean;
  hidden?: boolean;
}

/** The sheet as the owner described it. */
export const DEFAULT_DAILY_COLUMNS: DailyColumn[] = [
  { key: 'name', label: 'Name', type: 'text', builtin: true },
  { key: 'fileNo', label: 'File Number', type: 'text', builtin: true },
  { key: 'contact', label: 'Contact Number', type: 'text', builtin: true },
  { key: 'size', label: 'Size', type: 'text', builtin: true },
  { key: 'type', label: 'Type', type: 'text', builtin: true },
  { key: 'society', label: 'Society', type: 'text', builtin: true },
  { key: 'received', label: 'Received Amount', type: 'money', builtin: true },
  { key: 'sent', label: 'Send Amount', type: 'money', builtin: true },
];

/** The computed column, always last. Its label is editable like the rest. */
export const PROFIT_KEY = 'profit';
export const DEFAULT_PROFIT_LABEL = 'Profit';
export const SERIAL_LABEL = 'Sr. No.';

export const MAX_DAILY_COLUMNS = 40;

const TYPES: DailyColumnType[] = ['text', 'number', 'money'];

/**
 * The stored columns, made safe to render: every built-in present (in its
 * stored place, or appended if it was somehow lost), labels trimmed and never
 * empty, keys unique.
 */
export function normalizeColumns(raw: unknown): DailyColumn[] {
  const seen = new Set<string>();
  const out: DailyColumn[] = [];
  if (Array.isArray(raw)) {
    for (const value of raw) {
      const col = (value ?? {}) as Record<string, unknown>;
      const key = typeof col.key === 'string' ? col.key.trim() : '';
      if (!key || seen.has(key) || key === PROFIT_KEY) continue;
      const builtin = DEFAULT_DAILY_COLUMNS.find((c) => c.key === key);
      const type = builtin ? builtin.type : TYPES.includes(col.type as DailyColumnType) ? (col.type as DailyColumnType) : 'text';
      const label = String(col.label ?? '').trim().slice(0, 40) || builtin?.label || 'Column';
      seen.add(key);
      out.push({ key, label, type, ...(builtin ? { builtin: true } : {}), ...(col.hidden ? { hidden: true } : {}) });
    }
  }
  for (const builtin of DEFAULT_DAILY_COLUMNS) {
    if (!seen.has(builtin.key)) out.push({ ...builtin });
  }
  return out.slice(0, MAX_DAILY_COLUMNS);
}

export function normalizeProfitLabel(raw: unknown): string {
  return String(raw ?? '').trim().slice(0, 40) || DEFAULT_PROFIT_LABEL;
}

/** A new custom column's key: permanent, never reused. */
export function newColumnKey(existing: DailyColumn[], nowMs: number): string {
  let key = `c${nowMs.toString(36)}`;
  for (let i = 1; existing.some((c) => c.key === key); i++) key = `c${nowMs.toString(36)}${i}`;
  return key;
}

/** A cell value as stored: numbers for number/money columns, trimmed text otherwise. */
export function cleanCell(type: DailyColumnType, value: unknown): string | number | null {
  if (type === 'text') {
    const text = String(value ?? '').trim().slice(0, 500);
    return text || null;
  }
  const raw = String(value ?? '').replace(/[^0-9.-]/g, '');
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** Cleans a whole row against the columns. Keys the sheet does not know are kept (a hidden or older column). */
export function cleanRow(columns: DailyColumn[], values: unknown): Record<string, string | number> {
  const source = (values ?? {}) as Record<string, unknown>;
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(source)) {
    if (key === PROFIT_KEY) continue;
    const col = columns.find((c) => c.key === key);
    const cleaned = cleanCell(col?.type ?? 'text', value);
    if (cleaned !== null) out[key] = cleaned;
  }
  return out;
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);

/** Received − Sent. */
export function rowProfit(values: Record<string, unknown>): number {
  return Math.round((num(values.received) - num(values.sent)) * 100) / 100;
}

/** Column totals for every number/money column, plus profit. */
export function sheetTotals(columns: DailyColumn[], rows: Array<{ values: Record<string, unknown> }>): Record<string, number> {
  const totals: Record<string, number> = { [PROFIT_KEY]: 0 };
  for (const col of columns) if (col.type !== 'text') totals[col.key] = 0;
  for (const row of rows) {
    for (const col of columns) if (col.type !== 'text') totals[col.key] += num(row.values[col.key]);
    totals[PROFIT_KEY] += rowProfit(row.values);
  }
  for (const key of Object.keys(totals)) totals[key] = Math.round(totals[key] * 100) / 100;
  return totals;
}
