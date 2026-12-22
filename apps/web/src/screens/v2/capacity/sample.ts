import type { CapacityReply } from '@uptimo/shared/machine-specs';

/** A made-up plant for the guard tests that walk every screen's figures: two models, three machines, one stop. */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AT = '2026-12-01T00:00:00.000Z';
const spec = (value: number) => ({ value, confirmedBy: id(99), confirmedAt: AT, source: null });

export const CAPACITY_SAMPLE: CapacityReply = {
  asOf: '2026-12-22',
  from: '2026-09-23',
  months: 3,
  models: [
    {
      key: 'VX800',
      name: 'VX 800',
      make: null,
      envelope: 'table',
      aliases: [],
      specs: { xTravel: spec(800), yTravel: spec(500), tableLoad: spec(600) },
      updatedAt: AT,
    },
  ],
  machines: [1, 2, 3].map((n) => ({
    id: id(n),
    code: `VX-0${n}`,
    category: 'VMC',
    model: n < 3 ? 'VX 800' : 'TL 9',
    modelKey: n < 3 ? 'VX800' : null,
    status: 'active' as const,
    stopped: n === 2,
  })),
  steps: [
    {
      category: 'VMC',
      size: { envelope: 'table', x: 800, y: 500, load: 600, height: null },
      models: ['VX800'],
      machineIds: [id(1), id(2)],
      ableIds: [id(1), id(2)],
      availableHours: 1000,
      breakdownHours: 12,
      pmHours: 4,
    },
  ],
  stopped: [
    { ticketId: id(10), ref: 'BD-1', machineId: id(2), reportedAt: AT, backupIds: [id(1)] },
  ],
  may: { edit: false },
};
