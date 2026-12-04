/**
 * Payment plans (owner, 2026-12-04) — a down payment and monthly instalments,
 * with a reminder before and on every due date.
 *
 * A plan is a list of **items**, each a label, a due day, an amount and what
 * has been paid against it. The down payment is item 0 when there is one. The
 * arithmetic is here, pure, so the form's preview and the server agree.
 *
 * Dependency-free so the unit tests run under raw `--experimental-strip-types`.
 */

export interface PlanItem {
  label: string;
  /** `YYYY-MM-DD`, Karachi. */
  dueDayKey: string;
  amount: number;
  paidAmount: number;
  /** `YYYY-MM-DD` of the last payment against it. */
  paidOn: string | null;
  isDownPayment?: boolean;
}

export interface PlanDraft {
  totalAmount: number;
  downPayment: number;
  /** When the down payment was (or is to be) received. */
  downPaymentDay: string;
  /** Whether the down payment has already been received. */
  downPaymentReceived: boolean;
  installments: number;
  /** The first instalment's due day; later ones fall on the same day of each month. */
  firstDueDay: string;
  /** Months between instalments: 1 monthly, 3 quarterly. */
  everyMonths?: number;
}

const money = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
};

const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

/**
 * `day` plus `months`, keeping the day of the month where it exists and taking
 * the month's last day where it does not (31 Jan + 1 month = 28/29 Feb).
 */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const targetMonth = m - 1 + months;
  const lastDay = new Date(Date.UTC(y, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, targetMonth, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

/** What is wrong with the draft, in words. Empty when it can be built. */
export function validatePlanDraft(draft: PlanDraft): string[] {
  const errors: string[] = [];
  const total = money(draft.totalAmount);
  const down = money(draft.downPayment);
  const n = Math.floor(Number(draft.installments));
  if (total <= 0) errors.push('Enter the total amount the client will pay.');
  if (down > total) errors.push('The down payment cannot be more than the total.');
  if (down > 0 && !isDay(draft.downPaymentDay)) errors.push('Choose the down payment date.');
  if (total - down > 0) {
    if (!Number.isFinite(n) || n < 1) errors.push('Enter how many instalments the rest is paid in.');
    else if (n > 120) errors.push('Keep it to 120 instalments or fewer.');
    if (!isDay(draft.firstDueDay)) errors.push('Choose when the first instalment is due.');
  }
  return errors;
}

/**
 * The schedule: the down payment (if any), then `installments` equal amounts
 * rounded to the rupee, the last one taking whatever rounding left over so the
 * items always add up to the total exactly.
 */
export function buildPlanItems(draft: PlanDraft): PlanItem[] {
  const total = money(draft.totalAmount);
  const down = Math.min(money(draft.downPayment), total);
  const items: PlanItem[] = [];
  if (down > 0) {
    items.push({
      label: 'Down payment',
      dueDayKey: draft.downPaymentDay,
      amount: down,
      paidAmount: draft.downPaymentReceived ? down : 0,
      paidOn: draft.downPaymentReceived ? draft.downPaymentDay : null,
      isDownPayment: true,
    });
  }
  const rest = total - down;
  const n = Math.max(1, Math.floor(Number(draft.installments) || 1));
  const every = Math.max(1, Math.floor(Number(draft.everyMonths) || 1));
  if (rest > 0 && isDay(draft.firstDueDay)) {
    const each = Math.floor(rest / n);
    for (let i = 0; i < n; i++) {
      const amount = i === n - 1 ? rest - each * (n - 1) : each;
      items.push({
        label: `Instalment ${i + 1}`,
        dueDayKey: addMonths(draft.firstDueDay, i * every),
        amount,
        paidAmount: 0,
        paidOn: null,
      });
    }
  }
  return items;
}

export interface PlanSummary {
  total: number;
  paid: number;
  outstanding: number;
  overdue: number;
  overdueCount: number;
  /** The first item not fully paid, or null when the plan is settled. */
  next: (PlanItem & { index: number }) | null;
  settled: boolean;
}

/** Totals and the next thing due, as of `todayKey`. */
export function summarizePlan(items: PlanItem[], todayKey: string): PlanSummary {
  let total = 0;
  let paid = 0;
  let overdue = 0;
  let overdueCount = 0;
  let next: PlanSummary['next'] = null;
  items.forEach((item, index) => {
    const amount = money(item.amount);
    const got = Math.min(money(item.paidAmount), amount);
    total += amount;
    paid += got;
    if (got < amount) {
      if (!next) next = { ...item, index };
      if (item.dueDayKey < todayKey) {
        overdue += amount - got;
        overdueCount += 1;
      }
    }
  });
  return { total, paid, outstanding: total - paid, overdue, overdueCount, next, settled: total > 0 && paid >= total };
}

/** Whether an item is fully paid. */
export function itemPaid(item: PlanItem): boolean {
  return money(item.paidAmount) >= money(item.amount);
}

/**
 * Applies a payment to one item. Refuses more than is left on it, so a typo
 * cannot mark a plan settled.
 */
export function applyPayment(items: PlanItem[], index: number, amount: number, dayKey: string): PlanItem[] {
  const item = items[index];
  if (!item) throw new Error('That instalment no longer exists.');
  const pay = money(amount);
  if (pay <= 0) throw new Error('Enter the amount received.');
  const left = money(item.amount) - money(item.paidAmount);
  if (pay > left) throw new Error(`Only ${left.toLocaleString('en-PK')} is left on ${item.label}.`);
  if (!isDay(dayKey)) throw new Error('Choose the date it was received.');
  return items.map((it, i) => (i === index ? { ...it, paidAmount: money(it.paidAmount) + pay, paidOn: dayKey } : it));
}

/** Cleans a schedule sent from a form: amounts to whole rupees, labels trimmed, bad days refused. */
export function cleanItems(raw: unknown): PlanItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((value, i) => {
      const item = (value ?? {}) as Record<string, unknown>;
      const amount = money(item.amount);
      return {
        label: String(item.label ?? '').trim().slice(0, 60) || `Instalment ${i + 1}`,
        dueDayKey: isDay(item.dueDayKey) ? item.dueDayKey : '',
        amount,
        paidAmount: Math.min(money(item.paidAmount), amount),
        paidOn: isDay(item.paidOn) ? item.paidOn : null,
        ...(item.isDownPayment ? { isDownPayment: true } : {}),
      };
    })
    .filter((item) => item.amount > 0 && item.dueDayKey);
}
