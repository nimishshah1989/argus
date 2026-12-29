import { describe, expect, it } from 'vitest';
import type { ServiceExpiryReply } from '@uptimo/shared';
import { expiryRows, expirySummary, monthCounts, nextMonths } from './contracts.js';

/** ADR 0344: states by each line's own reminder, the four tiles and the 12 months of what ends or falls due. */

const M1 = '00000000-0000-0000-0000-000000000001';
const M2 = '00000000-0000-0000-0000-000000000002';
const M3 = '00000000-0000-0000-0000-000000000003';
const SCRAPPED = '00000000-0000-0000-0000-000000000009';
const TODAY = '2026-12-29';

const line = (
  id: string,
  over: Partial<ServiceExpiryReply['lines'][number]>,
): ServiceExpiryReply['lines'][number] => ({
  id: `00000000-0000-0000-0000-0000000001${id}`,
  machineId: M1,
  kind: 'amc',
  type: 'AMC (Comprehensive)',
  form: null,
  vendor: null,
  endsOn: null,
  notRenewing: false,
  remindDays: 15,
  ...over,
});

const REPLY: ServiceExpiryReply = {
  machines: [
    { id: M1, code: 'CP-01' },
    { id: M2, code: 'AR-02' },
    { id: M3, code: 'VC-11' },
  ],
  lines: [
    line('01', { endsOn: '2027-06-30' }),
    line('02', {
      machineId: M2,
      kind: 'legal',
      type: 'Pressure vessel test',
      endsOn: '2026-12-25',
    }),
    line('03', { machineId: M3, endsOn: '2026-12-31', notRenewing: true }),
    line('04', { machineId: M3, kind: 'calibration', endsOn: '2027-01-20', remindDays: 30 }),
    line('05', { machineId: M2, kind: 'warranty', endsOn: '2026-11-30' }),
    line('06', { machineId: null, kind: 'warranty' }),
    line('07', { machineId: SCRAPPED, endsOn: '2027-03-01' }),
  ],
};

describe('contracts and tests', () => {
  const rows = expiryRows(REPLY, TODAY);

  it('orders lines soonest first, passed first and undated last, with their state', () => {
    expect(rows.map((r) => [r.machine, r.left, r.state])).toEqual([
      ['AR-02', -29, 'expired'],
      ['AR-02', -4, 'expired'],
      ['VC-11', 2, 'soon'],
      ['VC-11', 22, 'soon'],
      ['', 62, 'valid'],
      ['CP-01', 183, 'valid'],
      ['', null, 'none'],
    ]);
  });

  it('a line inside its own window is soon; the same days outside it are valid', () => {
    const r = expiryRows(
      { ...REPLY, lines: [line('01', { endsOn: '2027-01-20', remindDays: 15 })] },
      TODAY,
    );
    expect(r[0]?.state).toBe('valid');
  });

  it('counts the tiles: expired, soon, machines with no running AMC or warranty, not renewing', () => {
    expect(expirySummary(REPLY, rows)).toEqual({
      lines: 7,
      machinesWithLines: 3,
      expired: 2,
      soon: 2,
      // AR-02's warranty has passed; CP-01 and VC-11 have one running
      noCover: 1,
      machines: 3,
      notRenewing: 1,
    });
  });

  it('counts the next 12 months by heading, from this month', () => {
    const months = nextMonths(TODAY);
    expect(months[0]).toBe('2026-12');
    expect(months[11]).toBe('2027-11');
    const counts = monthCounts(rows, months);
    expect(counts.amc).toEqual([1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0]);
    expect(counts.legal).toEqual(months.map(() => 0));
    expect(counts.calibration).toEqual([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });
});
