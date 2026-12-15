import type { SpareListReply } from '@uptimo/shared';

/**
 * Invented spares for the card list and the gallery only, never sent to a plant: the shape the stock screen draws
 * (two short, one typed name). Staging has no spare until the plant's SAP stock file is loaded.
 */
const base = {
  nameGu: null,
  nameHi: null,
  critical: false,
  criticalDecided: false,
  aliases: [],
  unitCost: null,
  fileAsOf: '2026-12-14T14:04:00.000Z',
  pending: false,
  active: true,
};

export const sparesSample: SpareListReply = {
  stockAsOf: '2026-12-14T14:04:00.000Z',
  counts: { all: 4, low: 2, critical: 0, pending: 1 },
  spares: [
    {
      ...base,
      id: '00000000-0000-4000-8000-0000000000a1',
      code: 'BRG-6205',
      name: 'Bearing 6205 ZZ',
      unit: 'nos',
      minQty: 4,
      fileQty: 9,
      stockNow: -1,
      low: true,
    },
    {
      ...base,
      id: '00000000-0000-4000-8000-0000000000a2',
      code: 'CNT-9A',
      name: 'Contactor 9 A',
      unit: 'nos',
      minQty: 1,
      fileQty: 1,
      stockNow: 0,
      low: true,
    },
    {
      ...base,
      id: '00000000-0000-4000-8000-0000000000a3',
      code: 'HO-68',
      name: 'Hydraulic oil 68',
      unit: 'ltr',
      minQty: 60,
      fileQty: 140,
      stockNow: 140,
      low: false,
    },
    {
      ...base,
      id: '00000000-0000-4000-8000-0000000000a4',
      code: 'NEW-1',
      name: 'Coupling spider L100',
      unit: 'nos',
      minQty: null,
      fileQty: null,
      fileAsOf: null,
      stockNow: null,
      low: false,
      pending: true,
    },
  ],
};
