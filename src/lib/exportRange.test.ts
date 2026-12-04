import test from 'node:test';
import assert from 'node:assert/strict';
import { describeBounds, exportBounds, inBounds, dayKeyOf } from './exportRange.ts';

// 2026-12-04 10:00 Karachi = 05:00 UTC.
const NOW = Date.UTC(2026, 11, 4, 5, 0, 0);

test('the day is Karachi’s, not UTC’s', () => {
  // 20:00 UTC on the 3rd is 01:00 on the 4th in Karachi.
  assert.equal(dayKeyOf(Date.UTC(2026, 11, 3, 20, 0)), '2026-12-04');
});

test('ranges resolve to inclusive day keys', () => {
  assert.deepEqual(exportBounds('TODAY', NOW), { from: '2026-12-04', to: '2026-12-04' });
  assert.deepEqual(exportBounds('YESTERDAY', NOW), { from: '2026-12-03', to: '2026-12-03' });
  assert.deepEqual(exportBounds('WEEK', NOW), { from: '2026-11-28', to: '2026-12-04' });
  assert.deepEqual(exportBounds('MONTH', NOW), { from: '2026-12-01', to: '2026-12-04' });
  assert.deepEqual(exportBounds('LAST_MONTH', NOW), { from: '2026-11-01', to: '2026-11-30' });
  assert.deepEqual(exportBounds('YEAR', NOW), { from: '2026-01-01', to: '2026-12-04' });
  assert.deepEqual(exportBounds('ALL', NOW), { from: null, to: null });
});

test('last month in January is December of the year before', () => {
  assert.deepEqual(exportBounds('LAST_MONTH', Date.UTC(2027, 0, 10)), { from: '2026-12-01', to: '2026-12-31' });
});

test('a custom range is put the right way round and ignores junk', () => {
  assert.deepEqual(exportBounds('CUSTOM', NOW, { from: '2026-12-09', to: '2026-12-01' }), { from: '2026-12-01', to: '2026-12-09' });
  assert.deepEqual(exportBounds('CUSTOM', NOW, { from: 'nope' }), { from: null, to: null });
});

test('inBounds compares the Karachi day', () => {
  const b = { from: '2026-12-04', to: '2026-12-04' };
  assert.equal(inBounds(Date.UTC(2026, 11, 3, 20, 0), b), true);
  assert.equal(inBounds(Date.UTC(2026, 11, 3, 18, 0), b), false);
  assert.equal(inBounds(null, b), false);
  assert.equal(inBounds(null, { from: null, to: null }), true);
});

test('bounds read as words', () => {
  assert.equal(describeBounds({ from: '2026-12-04', to: '2026-12-04' }), '4 Dec 2026');
  assert.equal(describeBounds({ from: null, to: null }), 'All dates');
});
