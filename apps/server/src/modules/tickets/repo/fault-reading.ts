import {
  FAULT_READER_VERSION,
  isCode,
  readFault,
  type CodeKind,
  type PlantRule,
  type ReadCode,
} from '@uptimo/domain/fault-codes';
import type { Glossary } from '@uptimo/domain/glossary';
import type { PoolClient } from 'pg';

/**
 * The part and fault codes the app stores for a report's words (ADR 0330): only the codes the reader is sure of,
 * marked as read by the app, with the reader's version. A reading with nothing sure in it stores no code but still
 * records the version, so the same reader does not read the row again.
 */
export interface StoredReading {
  system: string | null;
  part: string | null;
  fault: string | null;
  action: string | null;
  source: 'read' | 'person' | null;
  version: number | null;
}

/** One code the app suggested, as kept beside a person's check. */
export interface SuggestedCode {
  code: string;
  word: string;
  from: 'problem' | 'action';
  sure: boolean;
}

/**
 * What the app suggested when a person checked the codes (`code_suggested`, ADR 0330 point 8): every code it found,
 * sure or not, the reader's version and the two texts it read. Compared with the person's codes it tells a correction
 * from an agreement, which is what the reader learns from; it cannot be rebuilt once the reader changes.
 */
export interface Suggestion {
  version: number;
  problem: string | null;
  action_text: string | null;
  system: SuggestedCode | null;
  part: SuggestedCode | null;
  fault: SuggestedCode | null;
  action: SuggestedCode | null;
  /** The fields the person looked at (ADR 0332); null or absent means all of them (rows before 24 Dec). */
  checked?: readonly string[] | null;
}

const kept = (code: ReadCode | null): SuggestedCode | null =>
  code ? { code: code.code, word: code.word, from: code.from, sure: code.sure } : null;

export function suggestionFor(
  problem: string | null,
  correctiveAction: string | null,
  glossary?: Glossary,
  rules: readonly PlantRule[] = [],
): Suggestion {
  const read = readFault(problem, correctiveAction, { rules }, glossary);
  return {
    version: FAULT_READER_VERSION,
    problem,
    action_text: correctiveAction,
    system: kept(read.system),
    part: kept(read.item),
    fault: kept(read.fault),
    action: kept(read.action),
  };
}

/** What a person picked or confirmed at close-out (`report.codes`). */
export type PersonCodes = Partial<Record<CodeKind, string>>;

/** The report field a code a person sent names when it is not one of its list's codes. */
export class UnknownCodeError extends Error {
  field: string;
  constructor(kind: CodeKind) {
    super(`Not a ${kind} code`);
    this.field = `codes.${kind}`;
  }
}

const sure = (code: ReadCode | null): string | null => (code?.sure ? code.code : null);

export function storedReading(
  problem: string | null,
  correctiveAction: string | null,
  glossary?: Glossary,
  rules: readonly PlantRule[] = [],
): StoredReading {
  // The plant's approved words (ADR 0331) come before the reader's own lists.
  const read = readFault(problem, correctiveAction, { rules }, glossary);
  const system = sure(read.system);
  const part = sure(read.item);
  const fault = sure(read.fault);
  // What was done is only worth keeping beside a sure place, part or fault: on its own it says nothing about the
  // machine. It is read from the technician's own action words, so it is stored as read.
  const anything = system !== null || part !== null || fault !== null;
  const action = anything ? (read.action?.code ?? null) : null;
  return {
    system,
    part,
    fault,
    action,
    source: anything ? 'read' : null,
    version: FAULT_READER_VERSION,
  };
}

/**
 * The codes a person sent, checked against the lists, as the person's (no reader version: a re-read never touches
 * them). A person may leave any of them out, the cause included.
 */
export function personReading(codes: PersonCodes): StoredReading & { cause: string | null } {
  const pick = (kind: CodeKind): string | null => {
    const code = codes[kind]?.trim();
    if (!code) return null;
    if (!isCode(kind, code)) throw new UnknownCodeError(kind);
    return code;
  };
  const reading = {
    system: pick('system'),
    part: pick('part'),
    fault: pick('fault'),
    cause: pick('cause'),
    action: pick('action'),
  };
  const any = Object.values(reading).some((code) => code !== null);
  return { ...reading, source: any ? 'person' : null, version: null };
}

/** The six insert values, in the order `code_system, code_part, code_fault, code_action, code_source, code_read_version`. */
export function readingCodeValues(reading: StoredReading): (string | number | null)[] {
  // code_system, code_part, code_fault, code_action, code_source, code_read_version
  return [
    reading.system,
    reading.part,
    reading.fault,
    reading.action,
    reading.source,
    reading.version,
  ];
}

/** A report the fill command reads: its id and the two texts the codes come from. */
export interface ReadingRow {
  id: string;
  problem: string;
  corrective_action: string | null;
}

const PAGE_SQL = `SELECT id, problem, corrective_action FROM breakdown_report
  WHERE tenant_id = $1 AND code_source IS DISTINCT FROM 'person'
    AND (code_read_version IS NULL OR code_read_version < $2)
    AND ($3::uuid IS NULL OR id > $3::uuid)
  ORDER BY id LIMIT $4`;

/** One page of reports not read by this reader and not coded by a person, in id order after `after`. */
export async function readingPage(
  client: Pick<PoolClient, 'query'>,
  tenantId: string,
  page: { version: number; after: string | null; limit: number },
): Promise<ReadingRow[]> {
  const result = await client.query<ReadingRow>(PAGE_SQL, [
    tenantId,
    page.version,
    page.after,
    page.limit,
  ]);
  return result.rows;
}

// The guard repeats the page's condition, so a person who confirms codes between the read and the write wins.
const WRITE_SQL = `UPDATE breakdown_report
  SET code_system = $3, code_part = $4, code_fault = $5, code_action = $6, code_source = $7,
      code_read_version = $8, updated_at = now()
  WHERE tenant_id = $1 AND id = $2 AND code_source IS DISTINCT FROM 'person'
    AND (code_read_version IS NULL OR code_read_version < $8)`;

/** Stores one reading; 0 when a person coded the report meanwhile or this reader already read it. */
export async function writeReading(
  client: Pick<PoolClient, 'query'>,
  tenantId: string,
  id: string,
  reading: StoredReading,
): Promise<number> {
  const result = await client.query(WRITE_SQL, [tenantId, id, ...readingCodeValues(reading)]);
  return result.rowCount ?? 0;
}
