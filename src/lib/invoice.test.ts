import test from 'node:test';
import assert from 'node:assert/strict';
import { formatInvoiceNo, invoiceReference, nextInvoiceNo } from './invoice.ts';

test('invoice numbers are padded and junk is not a number', () => {
  assert.equal(formatInvoiceNo(42), 'INV-00042');
  assert.equal(formatInvoiceNo(123456), 'INV-123456');
  assert.equal(formatInvoiceNo(0), null);
  assert.equal(formatInvoiceNo(null), null);
});

test('a deal with no number keeps its old receipt reference', () => {
  assert.equal(invoiceReference({ id: 'abcdef123456', invoiceNo: null }), 'MRE-123456');
  assert.equal(invoiceReference({ id: 'x', invoiceNo: 7 }), 'INV-00007');
});

test('the counter starts at one and survives junk', () => {
  assert.equal(nextInvoiceNo(undefined), 1);
  assert.equal(nextInvoiceNo('9'), 1);
  assert.equal(nextInvoiceNo(41), 42);
});
