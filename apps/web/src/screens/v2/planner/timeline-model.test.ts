import { describe, expect, it } from 'vitest';
import { ROSTER_RULES_DEFAULT, type PlannerPosition } from '@uptimo/shared';
import { boardModel, type Reply } from './model.js';

const position = (id: string, extra: Partial<PlannerPosition> = {}): PlannerPosition => ({
  id,
  cell: 'Cell 1',
  section: null,
  label: id,
  category: 'operator',
  team: 'production',
  machineId: null,
  machineGroup: 'VMC',
  required: { '1': 1, '2': 1, '3': 1 },
  active: true,
  sort: 0,
  ...extra,
});

/** Three shifts that overlap by half an hour, as at the plant: 07:00 to 07:00 on one line. */
const reply = (placements: Reply['placements'], extra: Partial<Reply> = {}): Reply => ({
  shifts: [
    { code: '1', name: '1st shift', startsAt: '07:00', endsAt: '15:30' },
    { code: '2', name: '2nd shift', startsAt: '15:00', endsAt: '23:30' },
    { code: '3', name: '3rd shift', startsAt: '23:00', endsAt: '07:30' },
  ],
  rules: { ...ROSTER_RULES_DEFAULT },
  machines: [],
  positions: [position('vmc-1'), position('crew', { team: 'maintenance', category: 'support' })],
  people: [
    {
      id: 'a',
      name: 'Asha Example',
      title: null,
      employeeCode: 'a',
      employmentType: 'permanent',
      cell: 'Cell 1',
      machineGroup: 'VMC',
      maxShiftHours: 12,
      twoMachines: 'no',
      worksSunday: null,
      fixedShift: null,
      rosterRole: null,
      active: true,
      team: 'production',
    },
  ],
  placements,
  fingerprint: 'x',
  approval: null,
  lockedPlan: null,
  may: { edit: true, approve: true, settings: true },
  ...extra,
});

describe('the day line of the board', () => {
  it('runs from the first shift start for a day, with the three shift bands and a label every two hours', () => {
    const model = boardModel(reply([]));
    expect(model.axis).toBe(1470);
    expect(model.bands.map((b) => [b.name, b.start, b.time])).toEqual([
      ['1st shift', 0, '07:00 – 15:30'],
      ['2nd shift', 480, '15:00 – 23:30'],
      ['3rd shift', 960, '23:00 – 07:30'],
    ]);
    expect(model.ticks[0]).toEqual({ at: 0, label: '07:00' });
    expect(model.ticks[1]).toEqual({ at: 120, label: '09:00' });
    expect(model.ticks.at(-1)).toEqual({ at: 1440, label: '07:00' });
  });

  it('draws a person as a bar with hours, and an empty seat as a vacant bar without a person', () => {
    const row = boardModel(
      reply([{ positionId: 'vmc-1', personId: 'a', shiftCode: '1', hours: null }]),
    ).groups[0]!.rows[0]!;
    const first = row.bars.find((b) => b.shiftCode === '1')!;
    expect(first).toMatchObject({ personId: 'a', name: 'Asha Example', hours: 8, over: false });
    const vacant = row.bars.filter((b) => b.personId === null);
    expect(vacant.map((b) => b.shiftCode)).toEqual(['2', '3']);
    expect(vacant.every((b) => b.hours === 0 && b.name === '')).toBe(true);
  });

  it('marks planned time past the standard shift as overtime, for a crew post as well', () => {
    const board = reply([{ positionId: 'crew', personId: 'a', shiftCode: '1', hours: 12 }]);
    const crew = boardModel(board, undefined)
      .groups.flatMap((g) => g.rows)
      .find((r) => r.position.id === 'crew')!;
    const bar = crew.bars.find((b) => b.personId === 'a')!;
    expect(bar).toMatchObject({ hours: 12, over: true });
    expect(bar.end - bar.start).toBe(720);
  });
});
