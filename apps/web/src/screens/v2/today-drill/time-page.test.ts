// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import type { ResponseRepairReply } from '@uptimo/shared';
import { en } from '@uptimo/shared/i18n';
import { responseKpis } from '../dashboard/ResponseCards.js';
import { timePage } from './response.js';
import { isTimeKind, timePath } from './time-read.js';

const tr = (key: string, values: Record<string, unknown> = {}) =>
  ((en as Record<string, string>)[key] ?? key).replace(/\{\{(\w+)\}\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : whole,
  );
const t = tr as unknown as TFunction;

const row = (key: string, tickets: number, response: number | null, repair: number | null) => ({
  key,
  tickets,
  avgResponseMin: response,
  avgRepairMin: repair,
});

const reply: ResponseRepairReply = {
  from: '2026-01-01',
  to: '2026-12-20',
  segments: ['CNC'],
  tickets: 6,
  responseTickets: 6,
  repairTickets: 5,
  avgResponseMin: 20,
  avgRepairMin: 90,
  byMachine: [row('VC-1', 4, 10, 120), row('VC-2', 2, 40, 30)],
  byMonth: [row('2026-03', 2, 40, 30), row('2026-04', 4, 10, 120)],
  byPerson: [row('Person A', 4, 10, 120), row('', 2, 40, null)],
  byShift: [row('1', 3, 15, 80), row('', 3, 25, 100)],
  entries: [
    {
      ticketId: 't2',
      ref: 'BD-2',
      date: '2026-04-02',
      machine: 'VC-1',
      shift: '1',
      person: 'Person A',
      responseMin: 12,
      repairMin: 100,
    },
    {
      ticketId: 't1',
      ref: 'BD-1',
      date: '2026-03-01',
      machine: 'VC-2',
      shift: '',
      person: '',
      responseMin: 40,
      repairMin: null,
    },
  ],
};

/** Bhaven's review row 19: both response cards open a full page split by machine, month, person and shift. */
describe('Today’s response and repair drill-downs', () => {
  it('links each card to its page, keeping the years picked', () => {
    const [response, repair] = responseKpis(reply, tr, '2025,2026');
    expect(response?.link?.href).toBe('/analytics/today/drill/response?years=2025%2C2026');
    expect(repair?.link?.href).toBe('/analytics/today/drill/repair?years=2025%2C2026');
    expect(timePath('response', null)).toBe('/analytics/today/drill/response');
    expect(isTimeKind('repair') && !isTimeKind('avail')).toBe(true);
  });

  it('shows the card’s average, the slowest machine with 3 or more timed, and every split', () => {
    const page = timePage(reply, 'response', t);
    expect(page.title).toBe('Average response time');
    expect(page.kpis.map((k) => k.value)).toEqual(['20.0 min', '6', 'VC-1', 'Mar 2026']);
    expect(page.tables.map((x) => x.title)).toEqual([
      'By machine, slowest first',
      'By month',
      'By who led the work, slowest first',
      'By shift',
      'Every timed breakdown in the period, newest first',
    ]);
    expect(page.tables[0]?.rows.map((r) => r[0]?.text)).toEqual(['VC-2', 'VC-1']);
    expect(page.sheet.rows).toHaveLength(5);
  });

  it('sorts by the hands-on time on the repair page and names nobody and no shift in words', () => {
    const page = timePage(reply, 'repair', t);
    expect(page.tables[0]?.rows.map((r) => r[0]?.text)).toEqual(['VC-1', 'VC-2']);
    expect(page.tables[2]?.rows.map((r) => r[0]?.text)).toEqual(['Person A', 'Nobody named']);
    expect(page.tables[3]?.rows.map((r) => r[0]?.text)).toEqual(['Shift 1', 'No shift entered']);
  });
});
