import type { PoolClient } from 'pg';
import { SETUP_TEMPLATES, type SetupRow, type SetupTemplateStep } from '@uptimo/shared';
import type { AuthContext, Refusal } from '../../../kernel/index.js';
import { ErasedPersonError, ErasureKeyMissing } from '../../identity/index.js';
import type { TableRow } from './file.js';
import { STEP_RUNNERS, type Resolved, type StepRunner } from './steps.js';

type Values = Record<string, unknown>;

const same = (a: unknown, b: unknown): boolean => String(a ?? '') === String(b ?? '');

/** The values of the row that differ from what the plant holds; the key that names the row never changes. */
function patchOf(resolved: Resolved): Values {
  const { existing = {}, body, names } = resolved;
  return Object.fromEntries(
    Object.entries(body).filter(
      ([key, value]) => !names.includes(key) && !same(value, existing[key]),
    ),
  );
}

/** A unique index the row ran into, in words; null for any other failure. */
function conflict(error: unknown): string | null {
  const e = error as { code?: string; constraint?: string };
  if (e.code !== '23505') return null;
  if (e.constraint === 'person_phone_unique') return 'That phone number belongs to another person';
  return 'That code is already used';
}

const messageOf = (outcome: Refusal): string =>
  (outcome.body as { error?: { message?: string } }).error?.message ??
  'This row could not be saved';

/** What the write did, or why not: a refusal is a message, never a thrown error. */
async function write(
  tx: PoolClient,
  ctx: AuthContext,
  runner: StepRunner,
  resolved: Resolved,
): Promise<{ state: SetupRow['state']; problem: string | null; keys: string[] }> {
  const { existing, body } = resolved;
  if (!existing) {
    const made = await runner.create(tx, ctx, body);
    return made.status < 400
      ? { state: 'new', problem: null, keys: [] }
      : { state: 'error', problem: messageOf(made), keys: [] };
  }
  const patch = patchOf(resolved);
  const keys = Object.keys(patch);
  if (keys.length === 0) return { state: 'same', problem: null, keys };
  const locked = keys.find((key) => runner.locked?.[key]);
  if (locked) return { state: 'error', problem: runner.locked![locked]!, keys };
  const saved = await runner.update(tx, ctx, { id: existing.id as string, patch });
  return saved.status < 400
    ? { state: 'change', problem: null, keys }
    : { state: 'error', problem: messageOf(saved), keys };
}

/** One row inside its own savepoint, so a row the database refuses does not take the rows before it along. */
async function guarded<T>(tx: PoolClient, work: () => Promise<T>): Promise<T | string> {
  await tx.query('SAVEPOINT setup_row');
  try {
    const result = await work();
    await tx.query('RELEASE SAVEPOINT setup_row');
    return result;
  } catch (error) {
    await tx.query('ROLLBACK TO SAVEPOINT setup_row');
    if (error instanceof ErasedPersonError) return error.message;
    const known = conflict(error);
    if (known === null || error instanceof ErasureKeyMissing) throw error;
    return known;
  }
}

/**
 * Loads the rows of one file into the plant, in file order. Every row goes through the same create or edit the
 * settings screen uses, so its rules, its audit line and its refusals are the screen's own. The caller decides
 * whether the transaction is kept (apply) or rolled back (preview), which is why the two can never disagree.
 */
export async function runRows(
  tx: PoolClient,
  ctx: AuthContext,
  step: SetupTemplateStep,
  rows: readonly TableRow[],
): Promise<SetupRow[]> {
  const runner = STEP_RUNNERS[step];
  const resolve = await runner.load(tx, ctx);
  const headerOf = new Map(SETUP_TEMPLATES[step].map((column) => [column.key, column.header]));
  const seen = new Map<string, number>();
  const out: SetupRow[] = [];
  for (const row of rows) {
    const base = {
      row: row.row,
      cells: row.cells,
      changed: [] as string[],
      page: row.page ?? null,
    };
    const resolved = row.problem ?? resolve(row.values);
    if (typeof resolved === 'string') {
      out.push({ ...base, state: 'error', label: '', problem: resolved });
      continue;
    }
    const first = seen.get(resolved.key);
    if (first !== undefined) {
      const problem = `"${resolved.label}" is already on row ${first} of this file`;
      out.push({ ...base, state: 'error', label: resolved.label, problem });
      continue;
    }
    seen.set(resolved.key, row.row);
    const done = await guarded(tx, () => write(tx, ctx, runner, resolved));
    const result =
      typeof done === 'string' ? { state: 'error' as const, problem: done, keys: [] } : done;
    out.push({
      ...base,
      state: result.state,
      label: resolved.label,
      problem: result.problem,
      changed: result.keys.flatMap((key) => headerOf.get(runner.from?.[key] ?? key) ?? []),
    });
  }
  return out;
}

export function countStates(rows: readonly SetupRow[]): Record<SetupRow['state'], number> {
  const counts = { new: 0, change: 0, same: 0, error: 0 };
  for (const row of rows) counts[row.state] += 1;
  return counts;
}
