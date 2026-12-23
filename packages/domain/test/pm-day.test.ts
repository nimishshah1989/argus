import { describe, expect, it } from 'vitest';
import { pmDayLoad, type PmDayPerson } from '../src/pm-day.js';

const at = (personId: string, over: Partial<PmDayPerson> = {}): PmDayPerson => ({
  personId,
  onShift: true,
  minutes: 480,
  ...over,
});
const pm = (id: string, minutes: number | null, ...personIds: string[]) => ({
  id,
  minutes,
  personIds,
});

describe('one day of PMs against the people who do them (ADR 0317)', () => {
  it('takes every PM off the working day of each person on it', () => {
    const { people, team } = pmDayLoad(
      [at('p1'), at('p2'), at('p3')],
      [pm('a', 120, 'p1', 'p2'), pm('b', 60, 'p1')],
    );
    expect(people.map((one) => [one.pms, one.plannedMinutes, one.freeMinutes])).toEqual([
      [['a', 'b'], 180, 300],
      [['a'], 120, 360],
      [[], 0, 480],
    ]);
    expect(team).toEqual({
      onShift: 3,
      onPm: 2,
      plannedMinutes: 300,
      freeMinutes: 1140,
      unknown: 0,
    });
  });

  it('never reads a PM with no time as zero: the free time is unknown, and is left out of the team’s', () => {
    const { people, team } = pmDayLoad([at('p1'), at('p2')], [pm('a', null, 'p1')]);
    expect(people[0]).toMatchObject({ untimed: 1, plannedMinutes: 0, freeMinutes: null });
    expect(team).toMatchObject({ freeMinutes: 480, unknown: 1 });
  });

  it('says how far over the day a person is, and never a negative free time', () => {
    const { people } = pmDayLoad([at('p1')], [pm('a', 300, 'p1'), pm('b', 240, 'p1')]);
    expect(people[0]).toMatchObject({ freeMinutes: 0, overMinutes: 60 });
  });

  it('counts nobody who is off the roster, and knows no free time without a shift', () => {
    const { people, team } = pmDayLoad(
      [at('off', { onShift: false }), at('none', { minutes: null })],
      [pm('a', 60, 'off')],
    );
    expect(people.map((one) => one.freeMinutes)).toEqual([null, null]);
    expect(team).toMatchObject({ onShift: 1, onPm: 0, freeMinutes: null, unknown: 1 });
  });
});
