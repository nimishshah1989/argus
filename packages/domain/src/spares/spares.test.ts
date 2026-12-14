import { describe, expect, it } from 'vitest';
import { canIssueSpares, canManageSpares } from '../permissions/views.js';
import { isCriticalCandidate } from './critical.js';
import { namesInReportText, similarity, spareKey, suggestMatches } from './match.js';
import {
  fileNumber,
  findHeadings,
  mappingProblem,
  readStockRows,
  suggestMapping,
  type FileGrid,
  type StockFile,
} from './stock-file.js';
import { isLow, shortBy, stockNow } from './stock.js';
import { isSpareReason, spareWaitMinutes } from './waits.js';

describe('stock now', () => {
  it('is unknown, not zero, when no stock file has named the spare', () => {
    expect(stockNow(null, 2)).toBeNull();
    expect(shortBy(null, 5)).toBe(0);
  });

  it('keeps three decimals, never prints -0, and says how much a line is short', () => {
    expect(stockNow(10, 5.5)).toBe(4.5);
    expect(Object.is(stockNow(0.3, 0.1 + 0.2), 0)).toBe(true);
    expect(stockNow(1, 3)).toBe(-2);
    expect(shortBy(3, 5)).toBe(2);
    expect(shortBy(3, 3)).toBe(0);
    expect(isLow(2, 2)).toBe(true);
    expect(isLow(3, 2)).toBe(false);
    expect(isLow(null, 2)).toBe(false);
    expect(isLow(0, null)).toBe(false);
  });
});

const GRID: FileGrid = [
  ['Stock list of the plant'],
  [],
  ['Item', 'Description', 'UoM', 'Qty on hand', 'Rate'],
  ['B-6204', 'Bearing 6204 ZZ', 'nos', 12, '1,250.50'],
  ['OS-35', 'Oil seal 35x52x7', 'nos', '4', null],
  [null, null, null, null, null],
  ['B-6204', 'Bearing again', 'nos', 1, null],
  ['', 'No code', 'nos', 1, null],
  ['V-12', 'V belt B-52', 'nos', 'many', null],
];
const MAPPING = {
  code: 'Item',
  name: 'Description',
  stock: 'Qty on hand',
  unit: 'UoM',
  unitCost: 'Rate',
};

describe('reading a stock file', () => {
  const file = findHeadings(GRID) as StockFile;

  it('finds the heading row under a title line', () => {
    expect(file.headers).toEqual(['Item', 'Description', 'UoM', 'Qty on hand', 'Rate']);
    expect(file.top).toBe(2);
  });

  it('refuses a chosen column the file does not have, naming it and listing what the file has', () => {
    expect(mappingProblem(file.headers, MAPPING)).toBeNull();
    expect(mappingProblem(file.headers, { ...MAPPING, stock: 'Closing stock' })).toBe(
      'This file has no column "Closing stock", which was chosen for the stock quantity. This file has: Item, Description, UoM, Qty on hand, Rate. Choose the right column, or upload the right file.',
    );
    expect(mappingProblem(file.headers, { code: 'Item', name: 'Description' })).toMatch(
      /^Choose the column that holds the stock quantity\./,
    );
    expect(mappingProblem(file.headers, { ...MAPPING, name: 'item' })).toMatch(/for two things/);
  });

  it('offers last time’s columns and guesses only an exact Argus word', () => {
    expect(suggestMapping(file.headers, { code: 'ITEM', stock: 'Gone' })).toEqual({ code: 'Item' });
    expect(suggestMapping(['Code', 'Name', 'Stock', 'Material'], {})).toEqual({
      code: 'Code',
      name: 'Name',
      stock: 'Stock',
    });
  });

  it('reads the rows and says what is wrong with each bad one', () => {
    const rows = readStockRows(GRID, file, MAPPING);
    if ('problem' in rows) throw new Error(rows.problem);
    expect(rows.map((r) => [r.row, r.code, r.stock, r.problem])).toEqual([
      // Both rows of a repeated code are doubtful, the first as much as the second.
      [4, 'B-6204', 12, expect.stringContaining('is on row 7 too')],
      [5, 'OS-35', 4, null],
      [7, 'B-6204', 1, expect.stringContaining('already on row 4')],
      [8, '', 1, 'The spare code is empty'],
      [9, 'V-12', null, 'The stock quantity "many" is not a number'],
    ]);
    expect(rows[0]?.unitCost).toBe(1250.5);
    expect(rows[1]?.unitCost).toBeNull();
  });

  it('reads numbers the way a file writes them', () => {
    expect(fileNumber('1,23,456')).toBe(123456);
    expect(fileNumber(' 12.50 ')).toBe(12.5);
    expect(fileNumber('12 nos')).toBeNull();
    expect(fileNumber(null)).toBeNull();
  });

  it('takes a comma only as a thousands mark, and never an endless number', () => {
    expect(fileNumber('1,234.50')).toBe(1234.5);
    expect(fileNumber('1,234,567')).toBe(1234567);
    expect(fileNumber('12,34,567.25')).toBe(1234567.25);
    // A decimal comma is refused, not read as 125 or 1.2345.
    expect(fileNumber('12,5')).toBeNull();
    expect(fileNumber('1.234,5')).toBeNull();
    expect(fileNumber('1,2,3')).toBeNull();
    expect(fileNumber('9'.repeat(400))).toBeNull();
    expect(fileNumber(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('refuses a name too long for the list instead of cutting it', () => {
    const rows = readStockRows(
      [
        ['Item', 'Description', 'Qty on hand'],
        ['L-1', 'x'.repeat(201), 1],
        ['L-2', 'x'.repeat(200), 1],
      ],
      { headers: ['Item', 'Description', 'Qty on hand'], top: 0 },
      MAPPING,
    );
    if ('problem' in rows) throw new Error(rows.problem);
    expect(rows.map((r) => r.problem)).toEqual([
      'The spare name is longer than 200 characters',
      null,
    ]);
  });

  it('refuses a file with no headings or no rows', () => {
    expect(findHeadings([['only a title']])).toHaveProperty('problem');
    expect(findHeadings([['Code', 'code']])).toEqual({
      problem: 'The heading "code" appears twice. Rename one of the two columns and upload again.',
    });
    expect(
      readStockRows([['Item', 'Description', 'Qty on hand']], { headers: [], top: 0 }, MAPPING),
    ).toEqual({
      problem: 'The file has headings but no rows under them.',
    });
  });
});

describe('matching a typed name', () => {
  const targets = [
    { id: 'a', code: 'B-6204', name: 'Bearing 6204 ZZ', aliases: ['brg 6204'] },
    { id: 'b', code: 'B-6205', name: 'Bearing 6205 ZZ', aliases: [] },
    { id: 'c', code: 'OS-35', name: 'Oil seal 35x52x7', aliases: [] },
  ];

  it('takes a misspelt word as the word, and never one size for another', () => {
    expect(similarity('bering 6204', 'Bearing 6204 ZZ')).toBeGreaterThan(0.6);
    expect(similarity('Bearing 6204', 'Bearing 6205')).toBe(0);
    expect(similarity('oil seel', 'Oil seal 35x52x7')).toBeGreaterThan(0.5);
  });

  it('suggests the closest spares, an alias scoring 1', () => {
    expect(suggestMatches('BRG  6204', targets)).toEqual([{ id: 'a', score: 1 }]);
    expect(suggestMatches('bering 6204 zz', targets)[0]).toEqual({ id: 'a', score: 1 });
    expect(suggestMatches('coolant pump', targets)).toEqual([]);
  });

  it('keeps the vowel signs of Gujarati and Hindi, so two words stay two words', () => {
    // Belt and bolt differ only by a vowel sign, which is a combining mark.
    expect(spareKey('बेल्ट')).not.toBe(spareKey('बोल्ट'));
    expect(spareKey('બેલ્ટ')).not.toBe(spareKey('બોલ્ટ'));
    expect(spareKey('बेल्ट')).not.toContain(' ');
  });

  it('reads a size as one word however it was spaced', () => {
    expect(spareKey('Oil seal 35 x 52 x 7')).toBe('oil seal 35x52x7');
    expect(spareKey('Oil seal 35X52×7')).toBe('oil seal 35x52x7');
    expect(suggestMatches('oil seal 35 x 52 x 7', targets)).toEqual([{ id: 'c', score: 1 }]);
    // A word that merely ends in a digit beside a real x is left alone.
    expect(spareKey('Box 4')).toBe('box 4');
  });

  it('splits the text of an old report into names and drops "no"', () => {
    expect(namesInReportText('Bearing 6204,  oil seal; V belt')).toEqual([
      'Bearing 6204',
      'oil seal',
      'V belt',
    ]);
    expect(namesInReportText('No')).toEqual([]);
    expect(namesInReportText(' nil ')).toEqual([]);
    expect(namesInReportText(null)).toEqual([]);
  });
});

describe('critical candidates and roles', () => {
  const facts = {
    critical: false,
    decided: false,
    active: true,
    pending: false,
    jobs: 0,
    waits: 0,
  };
  it('asks once: after three jobs in ninety days or a wait, and never again after an answer', () => {
    expect(isCriticalCandidate({ ...facts, jobs: 2 })).toBe(false);
    expect(isCriticalCandidate({ ...facts, jobs: 3 })).toBe(true);
    expect(isCriticalCandidate({ ...facts, waits: 1 })).toBe(true);
    expect(isCriticalCandidate({ ...facts, jobs: 9, decided: true })).toBe(false);
    expect(isCriticalCandidate({ ...facts, jobs: 9, critical: true })).toBe(false);
    expect(isCriticalCandidate({ ...facts, jobs: 9, pending: true })).toBe(false);
  });

  it('lets the floor issue and the supervisor manage', () => {
    expect(canIssueSpares({ role: 'technician' })).toBe(true);
    expect(canIssueSpares({ role: 'plant_head' })).toBe(false);
    expect(canIssueSpares({ role: 'operator' })).toBe(false);
    expect(canManageSpares({ role: 'technician' })).toBe(false);
    expect(canManageSpares({ role: 'supervisor' })).toBe(true);
  });
});

describe('waiting for a spare', () => {
  const event = (ticketId: string, type: string, at: string, reason: string | null = null) => ({
    ticketId,
    type,
    at: `2026-12-01T${at}:00.000Z`,
    reason,
  });
  const FROM = '2026-12-01T00:00:00.000Z';
  const TO = '2026-12-02T00:00:00.000Z';

  it('knows the reason by whole words, in the code or in the plant’s label', () => {
    expect(isSpareReason('waiting_spare')).toBe(false);
    expect(isSpareReason('spare')).toBe(true);
    expect(isSpareReason('R3', 'Waiting for spare parts')).toBe(true);
    expect(isSpareReason('R4', 'From the store')).toBe(true);
    expect(isSpareReason('R5', 'Department meeting')).toBe(false);
    expect(isSpareReason('R6', 'Restore data')).toBe(false);
    expect(isSpareReason(null)).toBe(false);
  });

  it('counts a pause to its resume or close, only for the spare reason', () => {
    const minutes = spareWaitMinutes(
      [
        event('t1', 'pause', '10:00', 'spare'),
        event('t1', 'resume', '10:45'),
        event('t1', 'pause', '11:00', 'R5'),
        event('t1', 'resume', '12:00'),
        event('t2', 'pause', '09:00', 'R3'),
        event('t2', 'close', '09:20'),
      ],
      FROM,
      TO,
      (reason) => (reason === 'R3' ? 'Waiting for spare' : 'Department meeting'),
    );
    expect([...minutes]).toEqual([
      ['t1', 45],
      ['t2', 20],
    ]);
  });

  it('keeps the wait of a ticket that was cancelled and restored, less the time it was cancelled', () => {
    const minutes = spareWaitMinutes(
      [
        event('t1', 'pause', '10:00', 'spare'),
        event('t1', 'cancel', '10:30'),
        event('t1', 'restore', '11:30'),
        event('t1', 'resume', '12:00'),
      ],
      FROM,
      TO,
    );
    expect(minutes.get('t1')).toBe(60);
  });
});
