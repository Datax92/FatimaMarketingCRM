import test from 'node:test';
import assert from 'node:assert/strict';
import { buildXlsx, columnName, crc32, escapeXml, sheetName, workbookFiles, xlsxFileName } from './xlsx.ts';

test('column names run A..Z then AA', () => {
  assert.equal(columnName(0), 'A');
  assert.equal(columnName(25), 'Z');
  assert.equal(columnName(26), 'AA');
  assert.equal(columnName(27), 'AB');
  assert.equal(columnName(701), 'ZZ');
  assert.equal(columnName(702), 'AAA');
});

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('xml escaping removes control characters and escapes markup', () => {
  assert.equal(escapeXml('a<b>&"c"\u0001'), 'a&lt;b&gt;&amp;&quot;c&quot;');
});

test('sheet names are trimmed, cleaned and made unique', () => {
  const used = new Set<string>();
  assert.equal(sheetName('Leads: [Today]', used), 'Leads   Today');
  assert.equal(sheetName('Leads: [Today]', used), 'Leads   Today 2');
  assert.equal(sheetName('x'.repeat(40), new Set()).length, 31);
});

test('a workbook is a zip whose sheet carries every cell', () => {
  const bytes = buildXlsx([{ name: 'Leads', header: ['Name', 'Amount'], rows: [['Ali & Sons', 1500], ['B', null]] }]);
  // Local file header signature.
  assert.deepEqual([...bytes.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
  const files = Object.fromEntries(workbookFiles([{ name: 'Leads', header: ['Name', 'Amount'], rows: [['Ali & Sons', 1500]] }]));
  const sheet = files['xl/worksheets/sheet1.xml'];
  assert.match(sheet, /Ali &amp; Sons/);
  assert.match(sheet, /<c r="B2"><v>1500<\/v><\/c>/);
  assert.match(sheet, /<c r="A1" t="inlineStr" s="1">/);
});

test('file names are cleaned and given the extension once', () => {
  assert.equal(xlsxFileName('Leads / Today'), 'Leads Today.xlsx');
  assert.equal(xlsxFileName('a.xlsx'), 'a.xlsx');
});
