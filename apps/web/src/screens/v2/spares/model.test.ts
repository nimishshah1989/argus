import { describe, expect, it } from 'vitest';
import type { Spare, SpareLine, SpareListReply, SparesAnalysisReply } from '@uptimo/shared';
import {
  asOfIso,
  cleanMapping,
  lastNinetyDays,
  mappingReady,
  reportText,
  stockState,
  stockTakeaway,
  tabOf,
  usedTakeaway,
  worstFirst,
} from './model.js';

const words = (key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key;

const spare = (over: Partial<Spare>): Spare => ({
  id: '00000000-0000-4000-8000-000000000001',
  code: 'BRG-6205',
  name: 'Bearing 6205 ZZ',
  nameGu: null,
  nameHi: null,
  unit: 'nos',
  critical: false,
  criticalDecided: false,
  aliases: [],
  minQty: 4,
  unitCost: null,
  fileQty: 9,
  fileAsOf: '2026-12-14T14:04:00.000Z',
  stockNow: 9,
  low: false,
  pending: false,
  active: true,
  ...over,
});

const line = (over: Partial<SpareLine>): SpareLine => ({
  id: '00000000-0000-4000-8000-000000000010',
  ticketId: '00000000-0000-4000-8000-000000000020',
  spareId: '00000000-0000-4000-8000-000000000001',
  code: 'BRG-6205',
  name: 'Bearing 6205 ZZ',
  unit: 'nos',
  pending: false,
  qty: 2,
  unitCost: null,
  issuedAt: '2026-12-15T01:04:00.000Z',
  issuedByPersonId: null,
  sentAt: null,
  voidedAt: null,
  overrideReason: null,
  ...over,
});

describe('spares model', () => {
  it('reads the tab from the address and falls back to stock', () => {
    expect(tabOf('?tab=used')).toBe('used');
    expect(tabOf('?tab=nope')).toBe('stock');
    expect(tabOf('')).toBe('stock');
  });

  it('names each state and puts the short spares first', () => {
    const below = spare({ id: 'a', code: 'Z', stockNow: -1, low: true });
    const low = spare({ id: 'b', code: 'Y', stockNow: 0, low: true });
    const ok = spare({ id: 'c', code: 'A' });
    const typed = spare({ id: 'd', code: 'P', pending: true, stockNow: null });
    const none = spare({ id: 'e', code: 'N', stockNow: null, fileQty: null });
    expect([below, low, ok, typed, none].map(stockState)).toEqual([
      'below',
      'low',
      'ok',
      'pending',
      'unknown',
    ]);
    expect(worstFirst([ok, none, typed, low, below]).map((s) => s.id)).toEqual([
      'a',
      'b',
      'd',
      'e',
      'c',
    ]);
  });

  it('says nothing on an empty list and names the worst short spare otherwise', () => {
    const empty: SpareListReply = {
      spares: [],
      counts: { all: 0, low: 0, critical: 0, pending: 0 },
      stockAsOf: null,
    };
    expect(stockTakeaway(empty, words)).toBeNull();
    const reply: SpareListReply = {
      ...empty,
      spares: [spare({ id: 'ok' }), spare({ id: 'neg', stockNow: -1, low: true })],
      stockAsOf: '2026-12-14T14:04:00.000Z',
    };
    const line1 = stockTakeaway(reply, words);
    expect(line1?.tone).toBe('loss');
    expect(line1?.outlier).toBe('neg');
    expect(line1?.text).toContain('spares.stock.short');
    const fine = stockTakeaway({ ...reply, spares: [spare({})] }, words);
    expect(fine?.tone).toBe('gain');
  });

  it('writes the report text from the lines that are not withdrawn, cut to the field', () => {
    const lines = [
      line({}),
      line({ id: 'x', name: 'Coupling spider L100', qty: 1, pending: true }),
      line({ id: 'y', name: 'Withdrawn', voidedAt: '2026-12-15T02:00:00.000Z' }),
    ];
    expect(reportText(lines)).toBe('Bearing 6205 ZZ × 2, Coupling spider L100 × 1');
    expect(reportText([line({ name: 'x'.repeat(300) })]).length).toBe(200);
  });

  it('opens Used on the last ninety days and leads with a wait when a job waited', () => {
    expect(lastNinetyDays('2026-12-15')).toEqual({ from: '2026-09-17', to: '2026-12-15' });
    const a: SparesAnalysisReply = {
      from: '2026-09-17',
      to: '2026-12-15',
      hasCost: false,
      totals: { jobs: 1, lines: 2, cost: null },
      bySpare: [
        { key: 's1', label: 'Bearing', jobs: 1, lines: 1, cost: null, qty: 2, unit: 'nos' },
      ],
      byMachine: [],
      byProblem: [],
      waiting: { jobs: 0, minutes: 0, byMachine: [] },
    };
    expect(usedTakeaway(a, words).outlier).toBe('s1');
    expect(
      usedTakeaway({ ...a, waiting: { jobs: 1, minutes: 40, byMachine: [] } }, words).tone,
    ).toBe('loss');
    expect(
      usedTakeaway({ ...a, totals: { jobs: 0, lines: 0, cost: null }, bySpare: [] }, words).text,
    ).toBe('spares.used.none');
  });

  it('needs code, name and stock before a file is read, and drops blank optional columns', () => {
    expect(mappingReady({ code: 'Material', name: 'Text' })).toBe(false);
    const m = { code: 'Material', name: 'Text', stock: 'Unrestricted', unit: '', minQty: 'Min' };
    expect(mappingReady(m)).toBe(true);
    expect(cleanMapping(m)).toEqual({
      code: 'Material',
      name: 'Text',
      stock: 'Unrestricted',
      minQty: 'Min',
    });
  });

  it('sends the SAP time as ISO, and nothing when it is blank', () => {
    expect(asOfIso('')).toBeUndefined();
    expect(asOfIso('2026-12-14T19:34')).toMatch(/^2026-12-14T\d{2}:34:00\.000Z$/);
  });
});
