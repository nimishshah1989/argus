import { workbookBytes } from '@uptimo/shared/xlsx';
import { FAULTS } from './demo-breakdowns.js';
import type { LiveClient } from './demo-live-client.js';

/**
 * The demo's spares store: the part list with stock, cost and minimum, loaded through the stock-file route a
 * storekeeper uses (ADR 0090), then the critical list decided by a supervisor. Every spare name the twelve months of
 * history mention is in the list, so the names on the old reports match a part with a price.
 */

export interface Part {
  code: string;
  name: string;
  unit: string;
  /** Rupees. */
  cost: number;
  min: number;
  stock: number;
  critical?: true;
}

export const PARTS: readonly Part[] = [
  { code: 'ELC-FUS-6A', name: 'Control fuse 6A', unit: 'nos', cost: 45, min: 20, stock: 60 },
  { code: 'ELC-PRX-M12', name: 'Proximity sensor M12', unit: 'nos', cost: 1250, min: 6, stock: 7 },
  {
    code: 'MEC-SPB-SET',
    name: 'Spindle bearing set',
    unit: 'set',
    cost: 38500,
    min: 2,
    stock: 1,
    critical: true,
  },
  { code: 'MEC-ATC-SPR', name: 'ATC arm spring', unit: 'nos', cost: 2800, min: 2, stock: 5 },
  { code: 'LUB-FLT-01', name: 'Lubrication filter', unit: 'nos', cost: 640, min: 6, stock: 14 },
  { code: 'MEC-SHR-PIN', name: 'Shear pin', unit: 'nos', cost: 85, min: 25, stock: 70 },
  {
    code: 'HYD-SEAL-KIT',
    name: 'Seal kit',
    unit: 'set',
    cost: 4200,
    min: 4,
    stock: 3,
    critical: true,
  },
  {
    code: 'HYD-RLF-VLV',
    name: 'Relief valve',
    unit: 'nos',
    cost: 6900,
    min: 2,
    stock: 3,
    critical: true,
  },
  { code: 'PNU-PU-8MM', name: 'PU pipe 8 mm', unit: 'm', cost: 38, min: 100, stock: 240 },
  { code: 'MEC-CLT-PMP', name: 'Coolant pump', unit: 'nos', cost: 9800, min: 2, stock: 1 },
  { code: 'ELC-DR-ILK', name: 'Door interlock switch', unit: 'nos', cost: 3400, min: 3, stock: 6 },
  { code: 'ELC-LED-LMP', name: 'LED work lamp', unit: 'nos', cost: 1100, min: 4, stock: 8 },
  {
    code: 'ELC-FAN-SRV',
    name: 'Servo drive cooling fan',
    unit: 'nos',
    cost: 1650,
    min: 2,
    stock: 4,
  },
  {
    code: 'ELC-ENC-CBL',
    name: 'Encoder cable',
    unit: 'nos',
    cost: 5400,
    min: 2,
    stock: 2,
    critical: true,
  },
  { code: 'ELC-CTR-25A', name: 'Contactor 25A', unit: 'nos', cost: 1850, min: 4, stock: 9 },
  { code: 'HYD-OIL-68', name: 'Hydraulic oil 68', unit: 'litre', cost: 185, min: 100, stock: 380 },
  {
    code: 'CLT-CON-01',
    name: 'Coolant concentrate',
    unit: 'litre',
    cost: 310,
    min: 60,
    stock: 140,
  },
  {
    code: 'MEC-PLL-STD',
    name: 'Tool holder pull stud',
    unit: 'nos',
    cost: 950,
    min: 10,
    stock: 22,
  },
  {
    code: 'PNU-AIR-FLT',
    name: 'Compressor air filter element',
    unit: 'nos',
    cost: 3200,
    min: 3,
    stock: 2,
  },
  { code: 'MEC-BLT-SPN', name: 'Spindle drive belt', unit: 'nos', cost: 2150, min: 3, stock: 4 },
];

/** The spare names the history uses that the list lacks: none, or the demo's stock would not match its reports. */
export const unlistedHistoryNames = (): string[] =>
  [...new Set(FAULTS.map((fault) => fault.spare).filter(Boolean))].filter(
    (name) => !PARTS.some((part) => part.name === name),
  );

/** The stock file as the stores keep it: their own headings, a title line above them. */
function stockFile(): Uint8Array {
  const headings = ['Item', 'Description', 'UoM', 'Qty on hand', 'Min stock', 'Rate (INR)'];
  return workbookBytes([
    {
      name: 'Stock',
      rows: [
        ['Demo Precision Works: stores stock list'],
        [],
        headings,
        ...PARTS.map((p) => [p.code, p.name, p.unit, p.stock, p.min, p.cost]),
      ],
    },
  ]);
}

/**
 * Loads the stock file as of `asOf` (a plant instant not in the future), then lets the maintenance supervisor mark the
 * critical parts. Returns the id of every spare by name.
 */
export async function loadSpares(client: LiveClient, asOf: Date): Promise<Map<string, string>> {
  const up = await client.upload<{ batchId: string }>(
    'navya',
    '/api/v1/spares/stock/upload',
    stockFile(),
  );
  await client.call('navya', 'POST', `/api/v1/spares/stock/batches/${up.batchId}/load`, {
    mapping: {
      code: 'Item',
      name: 'Description',
      stock: 'Qty on hand',
      unit: 'UoM',
      minQty: 'Min stock',
      unitCost: 'Rate (INR)',
    },
    asOf: asOf.toISOString(),
  });
  const list = await client.call<{ spares: Array<{ id: string; name: string }> }>(
    'navya',
    'GET',
    '/api/v1/spares',
  );
  const ids = new Map(list.spares.map((spare) => [spare.name, spare.id]));
  for (const part of PARTS.filter((p) => p.critical))
    await client.call('navya', 'POST', `/api/v1/spares/${ids.get(part.name)}/critical`, {
      critical: true,
    });
  return ids;
}
