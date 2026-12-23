import type { PmDayItem, PmDayPersonReply, PmDayReply } from '@uptimo/shared/pm-day';

/** A made-up day for tests and the card map: coded machines and people, no real names (pii scan). */
const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const item = (n: number, over: Partial<PmDayItem>): PmDayItem => ({
  key: id(n),
  occurrenceId: id(n),
  ticketId: null,
  machineId: id(100 + n),
  machineCode: `VMC-0${n}`,
  cell: 'Cell A',
  title: 'Quarterly PM',
  standardMinutes: null,
  stage: 'confirmed',
  toleranceDays: 7,
  people: [],
  ...over,
});

const person = (n: number, over: Partial<PmDayPersonReply>): PmDayPersonReply => ({
  personId: id(200 + n),
  name: `Person ${n}`,
  onShift: true,
  minutes: 630,
  pms: [],
  plannedMinutes: 0,
  untimed: 0,
  freeMinutes: 630,
  overMinutes: 0,
  ...over,
});

const on = (n: number) => ({
  personId: id(200 + n),
  name: `Person ${n}`,
  role: 'primary' as const,
});

/** Monday 28 Dec 2026: a timed PM, one with no time, one with nobody on it, and one person off the roster. */
export const PM_DAY_SAMPLE: PmDayReply = {
  day: '2026-12-28',
  today: '2026-12-23',
  workingDay: true,
  hoursFrom: 'shift',
  items: [
    item(1, { standardMinutes: 210, people: [on(1)] }),
    item(2, { people: [on(2)] }),
    item(3, { standardMinutes: 90, stage: 'notified' }),
  ],
  people: [
    person(1, { pms: [id(1)], plannedMinutes: 210, freeMinutes: 420 }),
    person(2, { pms: [id(2)], untimed: 1, freeMinutes: null }),
    person(3, {}),
    person(4, { onShift: false, minutes: null, freeMinutes: null }),
  ],
  team: { onShift: 3, onPm: 2, plannedMinutes: 210, freeMinutes: 1050, unknown: 1 },
};
