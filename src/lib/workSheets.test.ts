import test from 'node:test';
import assert from 'node:assert/strict';
import { karachiInstant, karachiClock, reminderDayKey, reminderTiming, reminderMessage, normalizeReminderKind } from './reminders.ts';
import { addMonths, applyPayment, buildPlanItems, cleanItems, summarizePlan, validatePlanDraft } from './paymentPlan.ts';
import { cleanRow, newColumnKey, normalizeColumns, rowProfit, sheetTotals, DEFAULT_DAILY_COLUMNS } from './dailyEntries.ts';

/* ---------------- reminders ---------------- */

test('a Karachi date and time is the right instant, 09:00 by default', () => {
  assert.equal(karachiInstant('2026-12-05', '14:30'), Date.UTC(2026, 11, 5, 9, 30));
  assert.equal(karachiInstant('2026-12-05'), Date.UTC(2026, 11, 5, 4, 0));
  assert.equal(karachiInstant('nope'), null);
  assert.equal(karachiClock(Date.UTC(2026, 11, 5, 9, 30)), '14:30');
  assert.equal(reminderDayKey(Date.UTC(2026, 11, 4, 20, 0)), '2026-12-05');
});

test('timing is overdue, now, later today or upcoming', () => {
  const now = Date.UTC(2026, 11, 5, 7, 0); // 12:00 Karachi
  assert.equal(reminderTiming(Date.UTC(2026, 11, 4, 7, 0), now), 'OVERDUE');
  assert.equal(reminderTiming(Date.UTC(2026, 11, 5, 6, 0), now), 'NOW');
  assert.equal(reminderTiming(Date.UTC(2026, 11, 5, 10, 0), now), 'TODAY');
  assert.equal(reminderTiming(Date.UTC(2026, 11, 6, 4, 0), now), 'UPCOMING');
});

test('messages name the client and the time', () => {
  const dueMs = Date.UTC(2026, 11, 5, 9, 30);
  assert.match(reminderMessage({ kind: 'ARRIVAL', title: '', leadName: 'Ali', dueMs }), /Ali is arriving today at 14:30/);
  assert.match(reminderMessage({ kind: 'GENERAL', title: 'Call back', leadName: 'Ali', dueMs }), /14:30: Call back — Ali/);
  assert.equal(normalizeReminderKind('x'), 'GENERAL');
});

/* ---------------- payment plans ---------------- */

test('months roll over and short months clamp', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2026-11-15', 2), '2027-01-15');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
});

test('a plan is the down payment then equal instalments adding up exactly', () => {
  const items = buildPlanItems({
    totalAmount: 1_000_000,
    downPayment: 250_000,
    downPaymentDay: '2026-12-04',
    downPaymentReceived: true,
    installments: 7,
    firstDueDay: '2027-01-10',
  });
  assert.equal(items.length, 8);
  assert.equal(items[0].paidAmount, 250_000);
  assert.equal(items.reduce((s, i) => s + i.amount, 0), 1_000_000);
  assert.equal(items[1].amount, 107_142);
  assert.equal(items[7].amount, 750_000 - 107_142 * 6);
  assert.equal(items[7].dueDayKey, '2027-07-10');
});

test('a plan draft is checked in words', () => {
  assert.deepEqual(validatePlanDraft({ totalAmount: 0, downPayment: 0, downPaymentDay: '', downPaymentReceived: false, installments: 1, firstDueDay: '2026-12-01' }), ['Enter the total amount the client will pay.']);
  assert.equal(validatePlanDraft({ totalAmount: 100, downPayment: 200, downPaymentDay: '2026-12-01', downPaymentReceived: false, installments: 1, firstDueDay: '2026-12-01' }).length, 1);
  assert.deepEqual(validatePlanDraft({ totalAmount: 100, downPayment: 100, downPaymentDay: '2026-12-01', downPaymentReceived: true, installments: 0, firstDueDay: '' }), []);
});

test('summary counts paid, outstanding and overdue', () => {
  const items = buildPlanItems({ totalAmount: 300, downPayment: 100, downPaymentDay: '2026-11-01', downPaymentReceived: true, installments: 2, firstDueDay: '2026-11-20' });
  const s = summarizePlan(items, '2026-12-04');
  assert.equal(s.paid, 100);
  assert.equal(s.outstanding, 200);
  assert.equal(s.overdue, 100);
  assert.equal(s.overdueCount, 1);
  assert.equal(s.next?.label, 'Instalment 1');
  assert.equal(s.settled, false);
});

test('payments refuse more than is left', () => {
  const items = buildPlanItems({ totalAmount: 300, downPayment: 0, downPaymentDay: '', downPaymentReceived: false, installments: 3, firstDueDay: '2026-12-01' });
  const after = applyPayment(items, 0, 60, '2026-12-02');
  assert.equal(after[0].paidAmount, 60);
  assert.throws(() => applyPayment(after, 0, 41, '2026-12-02'), /Only 40 is left/);
  assert.equal(summarizePlan(applyPayment(after, 0, 40, '2026-12-03'), '2026-12-03').paid, 100);
});

test('items from a form are cleaned', () => {
  const items = cleanItems([{ label: ' A ', dueDayKey: '2026-12-01', amount: '1,500', paidAmount: 9000 }, { amount: 0, dueDayKey: '2026-12-01' }, { amount: 5, dueDayKey: 'x' }]);
  assert.equal(items.length, 1);
  assert.equal(items[0].amount, 1500);
  assert.equal(items[0].paidAmount, 1500);
  assert.equal(items[0].label, 'A');
});

/* ---------------- daily entries ---------------- */

test('columns keep every built-in, keep renamed labels, and drop junk', () => {
  const cols = normalizeColumns([{ key: 'society', label: 'Scheme', type: 'number' }, { key: 'c1', label: 'Plot', type: 'text' }, { key: 'c1', label: 'dup' }, { key: 'profit', label: 'x' }]);
  assert.equal(cols[0].key, 'society');
  assert.equal(cols[0].label, 'Scheme');
  // A built-in keeps its own type whatever is stored.
  assert.equal(cols[0].type, 'text');
  assert.equal(cols.filter((c) => c.key === 'c1').length, 1);
  assert.equal(cols.some((c) => c.key === 'profit'), false);
  assert.equal(cols.length, DEFAULT_DAILY_COLUMNS.length + 1);
});

test('rows are cleaned to their column types and profit is received less sent', () => {
  const cols = normalizeColumns([]);
  const row = cleanRow(cols, { name: '  Ali ', received: 'Rs 5,00,000', sent: '420000', profit: 99, empty: '' });
  assert.deepEqual(row, { name: 'Ali', received: 500000, sent: 420000 });
  assert.equal(rowProfit(row), 80000);
});

test('totals add every number column and the profit', () => {
  const cols = normalizeColumns([{ key: 'c1', label: 'Qty', type: 'number' }]);
  const totals = sheetTotals(cols, [{ values: { received: 100, sent: 40, c1: 2 } }, { values: { received: 50, c1: 3 } }]);
  assert.equal(totals.received, 150);
  assert.equal(totals.sent, 40);
  assert.equal(totals.profit, 110);
  assert.equal(totals.c1, 5);
});

test('new column keys never collide', () => {
  const key = newColumnKey([], 1000);
  assert.notEqual(newColumnKey([{ key, label: 'x', type: 'text' }], 1000), key);
});
