import type { PoolClient } from 'pg';
import { pmPlanTitle } from '@uptimo/shared';
import { docHeadsOf } from '../service.js';
import { setting } from './reads.js';

/**
 * The title every plan `pnpm pm:dates` writes carries; a second run finds its own plans by it. It names the company's
 * own PM form number when it has typed one (Cosmos: "Preventive maintenance (CE-MTN-F-02)"), else none (ADR 0362).
 */
export async function pmDatesTitle(client: PoolClient, tenantId: string): Promise<string> {
  return pmPlanTitle(docHeadsOf(await setting(client, tenantId, 'audit.forms'))?.pm?.formNo);
}

/** Machine ids by upper-cased code, for the codes given. */
export async function machineIdsByCode(
  client: PoolClient,
  codes: readonly string[],
): Promise<Map<string, string>> {
  const rows = (
    await client.query<{ id: string; code: string }>(
      'SELECT id, code FROM machine WHERE upper(code) = ANY($1::text[])',
      [codes.map((c) => c.toUpperCase())],
    )
  ).rows;
  return new Map(rows.map((r) => [r.code.toUpperCase(), r.id]));
}

/**
 * The machine's dated plan (ADR 0095): the one a first run wrote, or a new one that carries the machine's old plan
 * checklist (its own points).
 */
export async function datedPmPlan(
  client: PoolClient,
  tenantId: string,
  input: { machineId: string; intervalDays: number | null; lastDoneOn: string | null },
): Promise<{ id: string; added: boolean }> {
  const title = await pmDatesTitle(client, tenantId);
  const own = (
    await client.query<{ id: string }>(
      'SELECT id FROM pm_plan WHERE machine_id = $1 AND title = $2 AND pm_type_id IS NULL ORDER BY created_at LIMIT 1',
      [input.machineId, title],
    )
  ).rows[0];
  if (own) return { id: own.id, added: false };
  const old = (
    await client.query<{ checklist: unknown }>(
      `SELECT checklist FROM pm_plan WHERE machine_id = $1 AND title <> $2
         AND pm_type_id IS NULL ORDER BY active DESC, updated_at DESC LIMIT 1`,
      [input.machineId, title],
    )
  ).rows[0];
  const row = (
    await client.query<{ id: string }>(
      `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, last_done_on, checklist, active)
       VALUES ($1, $2, $3, $4, $5, $6, true) RETURNING id`,
      [
        tenantId,
        input.machineId,
        title,
        input.intervalDays,
        input.lastDoneOn,
        JSON.stringify(old?.checklist ?? []),
      ],
    )
  ).rows[0]!;
  return { id: row.id, added: true };
}

/** Switches off every active plan of the full PM but the ones named; returns how many. */
export async function retirePmPlansExcept(
  client: PoolClient,
  keep: readonly string[],
): Promise<number> {
  const result = await client.query(
    `UPDATE pm_plan SET active = false, updated_at = now()
     WHERE active AND pm_type_id IS NULL AND NOT (id = ANY($1::uuid[]))`,
    [keep],
  );
  return result.rowCount ?? 0;
}
