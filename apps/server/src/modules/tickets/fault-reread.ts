import type { PoolClient } from 'pg';
import { FAULT_READER_VERSION } from '@uptimo/domain/fault-codes';
import { plantGlossary } from '../plant/index.js';
import { storedReading, type StoredReading } from './repo/fault-reading.js';

/**
 * Fills the part and fault codes on reports the app has not read yet, or read with an older reader (ADR 0330). Only
 * codes the reader is sure of are stored, marked as read by the app. A report whose codes a person picked or
 * confirmed is never touched, and the report's own words never change. Without `apply` nothing is written and the
 * result says what a run would store; a second run with the same reader writes nothing.
 */
export interface CodeCount {
  code: string;
  reports: number;
}

export interface FaultRereadResult {
  applied: boolean;
  /** Reports the run looked at: never read, or read by an older reader, and not coded by a person. */
  toRead: number;
  /** Of those, how many get at least one code. */
  coded: number;
  systems: CodeCount[];
  parts: CodeCount[];
  faults: CodeCount[];
  written: number;
}

interface Row {
  id: string;
  problem: string;
  corrective_action: string | null;
}

const PAGE = 500;

const PAGE_SQL = `SELECT id, problem, corrective_action FROM breakdown_report
  WHERE tenant_id = $1 AND code_source IS DISTINCT FROM 'person'
    AND (code_read_version IS NULL OR code_read_version < $2)
    AND ($3::uuid IS NULL OR id > $3::uuid)
  ORDER BY id LIMIT $4`;

// The version guard repeats the page's condition, so a person who confirms codes between the read and the write wins.
const WRITE_SQL = `UPDATE breakdown_report
  SET code_system = $3, code_part = $4, code_fault = $5, code_action = $6, code_source = $7,
      code_read_version = $8, updated_at = now()
  WHERE tenant_id = $1 AND id = $2 AND code_source IS DISTINCT FROM 'person'
    AND (code_read_version IS NULL OR code_read_version < $8)`;

function tally(counts: Map<string, number>, code: string | null): void {
  if (code !== null) counts.set(code, (counts.get(code) ?? 0) + 1);
}

const ranked = (counts: Map<string, number>): CodeCount[] =>
  [...counts]
    .map(([code, reports]) => ({ code, reports }))
    .sort((a, b) => b.reports - a.reports || a.code.localeCompare(b.code));

async function write(
  client: PoolClient,
  tenantId: string,
  id: string,
  reading: StoredReading,
): Promise<number> {
  const result = await client.query(WRITE_SQL, [
    tenantId,
    id,
    reading.system,
    reading.part,
    reading.fault,
    reading.action,
    reading.source,
    reading.version,
  ]);
  return result.rowCount ?? 0;
}

export async function rereadFaultCodes(
  client: PoolClient,
  tenantId: string,
  options: { apply: boolean },
): Promise<FaultRereadResult> {
  const glossary = await plantGlossary(client, tenantId);
  const counts = { systems: new Map<string, number>(), parts: new Map(), faults: new Map() };
  const result: FaultRereadResult = {
    applied: options.apply,
    toRead: 0,
    coded: 0,
    systems: [],
    parts: [],
    faults: [],
    written: 0,
  };
  let after: string | null = null;
  for (;;) {
    const page: { rows: Row[] } = await client.query<Row>(PAGE_SQL, [
      tenantId,
      FAULT_READER_VERSION,
      after,
      PAGE,
    ]);
    if (page.rows.length === 0) break;
    for (const row of page.rows) {
      const reading = storedReading(row.problem, row.corrective_action, glossary);
      result.toRead += 1;
      if (reading.source !== null) result.coded += 1;
      tally(counts.systems, reading.system);
      tally(counts.parts, reading.part);
      tally(counts.faults, reading.fault);
      if (options.apply) result.written += await write(client, tenantId, row.id, reading);
    }
    after = (page.rows.at(-1) as Row).id;
  }
  result.systems = ranked(counts.systems);
  result.parts = ranked(counts.parts);
  result.faults = ranked(counts.faults);
  return result;
}

/** The result as the lines the command prints: counts per code, never a report's words. */
export function faultRereadLines(result: FaultRereadResult): string[] {
  const list = (counts: CodeCount[]): string =>
    counts.map((c) => `${c.code} ${c.reports}`).join(', ') || 'none';
  const lines = [
    `Reports to read: ${result.toRead}; the app is sure of at least one code on ${result.coded}.`,
    `  where on the machine: ${list(result.systems)}`,
    `  part (an estimate until the plant has checked a sample): ${list(result.parts)}`,
    `  what went wrong: ${list(result.faults)}`,
  ];
  if (result.toRead === 0) lines.push('Every report is read by this reader; nothing to write.');
  else if (result.applied) lines.push(`Wrote ${result.written} of ${result.toRead} reports.`);
  else lines.push('Dry run: nothing written. Run again with --apply to store these codes.');
  return lines;
}
