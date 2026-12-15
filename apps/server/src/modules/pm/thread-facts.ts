import type { PoolClient } from 'pg';
import { machinesByIds } from '../plant/index.js';
import { assignmentsOf } from './repo/assignments.js';
import { occurrenceById } from './repo/occurrences.js';

/** What the conversation module needs to decide who may read a planned PM's thread. */
export interface PmThreadFacts {
  machineId: string;
  cell: string | null;
  assignedPersonIds: string[];
}

/** The machine, its cell and the people planned on one PM date; `null` when the plant has no such date. */
export async function pmThreadFacts(
  client: PoolClient,
  tenantId: string,
  occurrenceId: string,
): Promise<PmThreadFacts | null> {
  const occurrence = await occurrenceById(client, tenantId, occurrenceId);
  if (!occurrence) return null;
  const machine = (await machinesByIds(client, tenantId, [occurrence.machineId]))[0];
  const people = await assignmentsOf(client, tenantId, [occurrence.id]);
  return {
    machineId: occurrence.machineId,
    cell: machine?.cell ?? null,
    assignedPersonIds: people.map((row) => row.personId),
  };
}
