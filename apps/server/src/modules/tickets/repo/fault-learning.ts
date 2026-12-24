import type { CodeCheck, Decided, LearnKind, PlantRule } from '@uptimo/domain/fault-codes';
import type { PoolClient } from 'pg';
import type { Suggestion } from './fault-reading.js';

type Client = Pick<PoolClient, 'query'>;

/** The words this plant approved for the reader (ADR 0331 point 4), oldest decision first. */
export async function approvedRules(client: Client, tenantId: string): Promise<PlantRule[]> {
  const result = await client.query<PlantRule>(
    `SELECT kind, word, code FROM fault_code_rule
      WHERE tenant_id = $1 AND decision = 'approved' ORDER BY decided_at, word`,
    [tenantId],
  );
  return result.rows;
}

interface CheckRow {
  suggested: Suggestion;
  system: string | null;
  part: string | null;
  fault: string | null;
  person: string | null;
  month: string;
}

const SUGGESTED_KEY: Record<LearnKind, 'system' | 'part' | 'fault'> = {
  system: 'system',
  part: 'part',
  fault: 'fault',
};

/** The fields of one report a person actually looked at: a field left as the app showed it is no check. */
function lookedAt(suggested: Suggestion): LearnKind[] {
  const kinds = ['system', 'part', 'fault'] as const;
  const checked = suggested.checked;
  return checked ? kinds.filter((kind) => checked.includes(kind)) : [...kinds];
}

/**
 * Every person's check on this plant's reports, one per field (ADR 0330 point 8): what the app suggested beside
 * what the person chose, with the words it read, who checked and the plant month.
 */
export async function codeChecks(client: Client, tenantId: string): Promise<CodeCheck[]> {
  const result = await client.query<CheckRow>(
    `SELECT code_suggested AS suggested, code_system AS system, code_part AS part, code_fault AS fault,
            submitted_by_person_id AS person, to_char(date, 'YYYY-MM') AS month
       FROM breakdown_report
      WHERE tenant_id = $1 AND code_source = 'person' AND code_suggested IS NOT NULL
      ORDER BY date, id`,
    [tenantId],
  );
  return result.rows.flatMap((row) =>
    lookedAt(row.suggested).map((kind) => ({
      kind,
      suggested: row.suggested[SUGGESTED_KEY[kind]]?.code ?? null,
      chosen: row[kind],
      problem: row.suggested.problem,
      action: row.suggested.action_text,
      person: row.person,
      month: row.month,
    })),
  );
}

/** One decision as stored, with what the person saw. */
export interface DecisionRow extends Decided {
  decidedBy: string;
  decidedAt: Date;
  corrections: number;
  people: number;
  replay: { fixes: number; breaks: number; checked: number };
}

interface StoredDecision {
  kind: string;
  word: string;
  code: string;
  decision: 'approved' | 'rejected';
  decided_by_person_id: string;
  decided_at: Date;
  corrections: number;
  people: number;
  replay_fixes: number;
  replay_breaks: number;
  replay_checked: number;
}

const toDecision = (row: StoredDecision): DecisionRow => ({
  kind: row.kind,
  word: row.word,
  code: row.code,
  decision: row.decision,
  decidedBy: row.decided_by_person_id,
  decidedAt: row.decided_at,
  corrections: row.corrections,
  people: row.people,
  replay: { fixes: row.replay_fixes, breaks: row.replay_breaks, checked: row.replay_checked },
});

/** Every decision this plant took on a draft, newest first. */
export async function ruleDecisions(client: Client, tenantId: string): Promise<DecisionRow[]> {
  const result = await client.query<StoredDecision>(
    `SELECT kind, word, code, decision, decided_by_person_id, decided_at, corrections, people,
            replay_fixes, replay_breaks, replay_checked
       FROM fault_code_rule WHERE tenant_id = $1 ORDER BY decided_at DESC, word`,
    [tenantId],
  );
  return result.rows.map(toDecision);
}

/** Stores one decision; null when the same word, kind and code was decided meanwhile, or the word was approved. */
export async function insertDecision(
  client: Client,
  tenantId: string,
  decision: Omit<DecisionRow, 'decidedAt'>,
): Promise<DecisionRow | null> {
  const result = await client.query<StoredDecision>(
    `INSERT INTO fault_code_rule (tenant_id, kind, word, code, decision, decided_by_person_id,
       corrections, people, replay_fixes, replay_breaks, replay_checked)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT DO NOTHING
     RETURNING kind, word, code, decision, decided_by_person_id, decided_at, corrections, people,
               replay_fixes, replay_breaks, replay_checked`,
    [
      tenantId,
      decision.kind,
      decision.word,
      decision.code,
      decision.decision,
      decision.decidedBy,
      decision.corrections,
      decision.people,
      decision.replay.fixes,
      decision.replay.breaks,
      decision.replay.checked,
    ],
  );
  const row = result.rows[0];
  return row ? toDecision(row) : null;
}
