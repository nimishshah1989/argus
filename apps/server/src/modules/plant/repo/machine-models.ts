import type { PoolClient } from 'pg';
import type { MachineModel, SpecKey, StoredSpec } from '@uptimo/shared/machine-specs';
import { SPEC_KEYS } from '@uptimo/shared/machine-specs';
import { machineFiles } from '../../files/index.js';

type Db = Pick<PoolClient, 'query'>;
type Row = Record<string, unknown>;

/** One value as `machine_model.specs` keeps it (0125): the confirmer is a person id, never a name. */
export interface KeptSpec {
  value: number | string;
  by: string | null;
  at: string;
  fileName: string | null;
  page: number | null;
  /** Found online (ADR 0380): the page it is on and how much that page is worth. */
  url?: string | null;
  sourceKind?: 'maker' | 'dealer' | 'other' | null;
}
export type KeptSpecs = Partial<Record<SpecKey, KeptSpec>>;

export interface ModelRow {
  key: string;
  name: string;
  make: string | null;
  envelope: 'table' | 'turning';
  aliases: string[];
  specs: KeptSpecs;
  updatedAt: string;
}

const COLUMNS = 'model_key, name, make, envelope, aliases, specs, updated_at';

const KINDS = ['maker', 'dealer', 'other'] as const;

const iso = (value: unknown): string => new Date(value as string | Date).toISOString();

/** A value found online keeps its page and how much to trust it (ADR 0380); a dealer's page counts less. */
const webSource = (spec: Partial<KeptSpec>): Pick<KeptSpec, 'url' | 'sourceKind'> =>
  typeof spec.url === 'string'
    ? { url: spec.url, sourceKind: KINDS.find((k) => k === spec.sourceKind) ?? 'other' }
    : {};

/** Only the keys the product knows, each with a value of the right kind; anything else in the column is ignored. */
function keptSpecs(raw: unknown): KeptSpecs {
  const out: KeptSpecs = {};
  if (raw === null || typeof raw !== 'object') return out;
  for (const key of SPEC_KEYS) {
    const spec = (raw as Record<string, unknown>)[key] as Partial<KeptSpec> | undefined;
    if (!spec || (typeof spec.value !== 'number' && typeof spec.value !== 'string')) continue;
    out[key] = {
      value: spec.value,
      by: typeof spec.by === 'string' ? spec.by : null,
      at: typeof spec.at === 'string' ? spec.at : new Date(0).toISOString(),
      fileName: typeof spec.fileName === 'string' ? spec.fileName : null,
      page: typeof spec.page === 'number' ? spec.page : null,
      ...webSource(spec),
    };
  }
  return out;
}

const modelRow = (row: Row): ModelRow => ({
  key: row.model_key as string,
  name: row.name as string,
  make: (row.make as string | null) ?? null,
  envelope: row.envelope as ModelRow['envelope'],
  aliases: (row.aliases as string[]) ?? [],
  specs: keptSpecs(row.specs),
  updatedAt: iso(row.updated_at),
});

/** Every model of the plant, by name. */
export async function machineModels(tx: Db): Promise<ModelRow[]> {
  return (await tx.query(`SELECT ${COLUMNS} FROM machine_model ORDER BY name, model_key`)).rows.map(
    modelRow,
  );
}

export async function machineModelByKey(tx: Db, key: string): Promise<ModelRow | null> {
  const row = (await tx.query(`SELECT ${COLUMNS} FROM machine_model WHERE model_key = $1`, [key]))
    .rows[0];
  return row ? modelRow(row) : null;
}

/** Saves a model whole (its row locked by the caller's read): the specs passed are the full set it now keeps. */
export async function saveMachineModel(
  tx: Db,
  input: Omit<ModelRow, 'updatedAt'> & { tenantId: string; loginId: string | null },
): Promise<ModelRow> {
  const row = (
    await tx.query(
      `INSERT INTO machine_model (tenant_id, model_key, name, make, envelope, aliases, specs, updated_by_login_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (tenant_id, model_key) DO UPDATE SET
         name = EXCLUDED.name, make = EXCLUDED.make, envelope = EXCLUDED.envelope, aliases = EXCLUDED.aliases,
         specs = EXCLUDED.specs, updated_by_login_id = EXCLUDED.updated_by_login_id, updated_at = now()
       RETURNING ${COLUMNS}`,
      [
        input.tenantId,
        input.key,
        input.name,
        input.make,
        input.envelope,
        input.aliases,
        JSON.stringify(input.specs),
        input.loginId,
      ],
    )
  ).rows[0] as Row;
  return modelRow(row);
}

export async function removeMachineModel(tx: Db, key: string): Promise<ModelRow | null> {
  const row = (
    await tx.query(`DELETE FROM machine_model WHERE model_key = $1 RETURNING ${COLUMNS}`, [key])
  ).rows[0];
  return row ? modelRow(row) : null;
}

/** The model as a reply gives it: each confirmer's id swapped for their name (an erased person reads as no one). */
export function modelReply(
  row: ModelRow,
  nameOf: (personId: string) => string | null,
): MachineModel {
  const specs: Partial<Record<SpecKey, StoredSpec>> = {};
  for (const [key, spec] of Object.entries(row.specs) as [SpecKey, KeptSpec][]) {
    specs[key] = {
      value: spec.value,
      confirmedBy: spec.by ? nameOf(spec.by) : null,
      confirmedAt: spec.at,
      source: spec.url
        ? { url: spec.url, kind: spec.sourceKind ?? 'other' }
        : spec.fileName && spec.page
          ? { fileName: spec.fileName, page: spec.page }
          : null,
    };
  }
  return { ...row, specs };
}

/** The PDFs kept on these machines, newest first: the sheets a model's specs may be read from. */
export async function modelSheets(
  tx: PoolClient,
  machines: readonly { id: string; code: string }[],
): Promise<{ fileId: string; name: string; machineId: string; machineCode: string }[]> {
  const out: { fileId: string; name: string; machineId: string; machineCode: string }[] = [];
  for (const machine of machines.slice(0, 50)) {
    for (const file of await machineFiles(tx, machine.id)) {
      if (file.type !== 'application/pdf') continue;
      out.push({
        fileId: file.id,
        name: file.name,
        machineId: machine.id,
        machineCode: machine.code,
      });
    }
  }
  return out;
}
