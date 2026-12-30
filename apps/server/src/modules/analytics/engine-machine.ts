import type { MachineRow } from '@uptimo/domain';

type Row = Record<string, unknown>;

const text = (value: unknown): string | null => (value === null ? null : String(value));

/** The plant has switched this machine to "not counted in production data" (ticket 77a); the flag lives in `metadata`. */
const leftOutByPlant = (row: Row): boolean =>
  (row.metadata as Record<string, unknown> | null)?.excludedFromProduction === true;

/**
 * The plant files its Robot in a segment of its own; Bhavin's tool keeps it on the CNC master with category Robot, and
 * the engine's registers, tiles and checks are written for that (ADR 0397 point 4).
 */
const engineSegment = (segment: string | null): string | null =>
  segment === 'Robot' ? 'CNC' : segment;

/** A machine row as the engine reads it. */
export const engineMachine = (row: Row): MachineRow => ({
  id: row.id as string,
  code: row.code as string,
  segment: engineSegment(text(row.segment)),
  category: text(row.category),
  cell: text(row.cell),
  location: text(row.location),
  make: text(row.make),
  model: text(row.model),
  controller: text(row.controller),
  serial: text(row.serial),
  controllerModel: text(row.controller_model),
  controllerSerial: text(row.controller_serial),
  year: row.year as number | null,
  purchasedOn: text(row.purchased_on),
  powerKw: row.power_kw as number | null,
  capacityKva: row.capacity_kva as number | null,
  assetCode: text(row.asset_code),
  status: row.status as MachineRow['status'],
  criticality: row.criticality as MachineRow['criticality'],
  // The plant files a Robot in its own segment (and the imported master also marks its category Robot): it is never
  // production data. Any other machine is left out only when the plant switched it off in Settings.
  excludedFromProduction:
    row.segment === 'Robot' || row.category === 'Robot' || leftOutByPlant(row),
  metadata: row.metadata as Record<string, unknown>,
});
