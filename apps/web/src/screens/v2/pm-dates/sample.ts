import type { PmOccurrenceListReply } from '@uptimo/shared';
import type { PmDate } from './model.js';

/** Made-up dates for tests: coded machines, no real names (pii scan). Today is Tuesday 15 Dec 2026. */
export const TODAY = '2026-12-15';

const base: PmDate = {
  id: '00000000-0000-4000-8000-000000000001',
  machineId: '00000000-0000-4000-8000-0000000000a1',
  machineCode: 'VMC-01',
  cell: 'Cell A',
  planId: '00000000-0000-4000-8000-0000000000b1',
  planTitle: 'Quarterly PM',
  intervalDays: 91,
  lastDoneOn: '2026-09-21',
  plannedOn: '2026-12-22',
  toleranceDays: 7,
  source: 'plan',
  state: 'notified',
  stage: 'notified',
  notifiedAt: '2026-12-07T00:10:00.000Z',
  confirmedAt: null,
  confirmedByPersonId: null,
  lockedAt: null,
  doneOn: null,
  assignments: [],
  ticket: null,
};

export const pmDate = (over: Partial<PmDate>): PmDate => ({ ...base, ...over });

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

export const SAMPLE: PmOccurrenceListReply = {
  today: TODAY,
  noticeDays: 15,
  items: [
    pmDate({ id: id(1) }),
    pmDate({
      id: id(2),
      machineId: '00000000-0000-4000-8000-0000000000a2',
      machineCode: 'TC-07',
      state: 'confirmed',
      stage: 'confirmed',
      plannedOn: '2026-12-18',
      confirmedAt: '2026-12-10T05:00:00.000Z',
    }),
    pmDate({
      id: id(3),
      machineId: '00000000-0000-4000-8000-0000000000a3',
      machineCode: 'HMC-02',
      intervalDays: 30,
      lastDoneOn: null,
      state: 'missed',
      stage: 'missed',
      plannedOn: '2026-12-01',
    }),
    pmDate({
      id: id(4),
      machineId: '00000000-0000-4000-8000-0000000000a4',
      machineCode: 'VMC-09',
      state: 'locked',
      stage: 'in_progress',
      plannedOn: TODAY,
      ticket: { id: id(9), ref: 'PM-0042', status: 'working' },
    }),
  ],
};
