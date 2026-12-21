import type { Pool, PoolClient } from 'pg';
import { passwordProblem } from '@uptimo/domain';
import { withTenant } from '@uptimo/db';
import { endSessions, hashPassword, personColumns } from '../modules/identity/index.js';
import { audit } from '../modules/ops/index.js';
import {
  displayName,
  MAINTENANCE,
  planPeople,
  type Answers,
  type HrRow,
  type Plan,
  type PlantPerson,
  type StaffPlan,
} from './people-hr.js';

/**
 * Writes the on-roll plan (ADR 0250). One transaction: a dry run does every write and rolls back, so it reports
 * exactly what `--apply` would do, unique-key clashes included. Moving history rows off a duplicate needs a role
 * that may update `ticket_event` (the owner, `MIGRATION_DATABASE_URL`): the app login is refused there.
 */

export interface LoadOptions {
  apply: boolean;
  /** Who ran it; written on every audit line (which holds ids, never names). */
  operator: string;
  answers?: Answers;
  /** The one password every new or renamed login starts with; each person must change it at first sign-in. */
  defaultPassword?: string;
  /** Switch off the personal maintenance logins of people the roll does not list. */
  switchOffUnlisted?: boolean;
  /** Turn the `cellN` people back into shared cell logins. */
  cellPhones?: boolean;
  /** Name old-workbook codes no roll row explains "Former staff". */
  formerStaff?: boolean;
}

export interface Change {
  kind:
    | 'renamed'
    | 'created'
    | 'merged'
    | 'login'
    | 'waiting'
    | 'named-code'
    | 'switched-off'
    | 'cell-phone'
    | 'former-staff'
    | 'left';
  text: string;
}

export interface LoadResult {
  applied: boolean;
  changes: Change[];
  moved: Record<string, number>;
}

type Db = Pick<PoolClient, 'query'>;

/** One run: the transaction, the plant, the hashed default password and what was done. */
interface Run {
  tx: Db;
  tenantId: string;
  passwordHash: string;
  operator: string;
  out: LoadResult;
}

/** One audit line per change: `people_hr.<what>` on the person or login, ids only. */
async function note(
  run: Run,
  what: string,
  target: { entity: 'person' | 'login'; id: string },
  after: Record<string, unknown>,
): Promise<void> {
  await audit.record(run.tx, {
    tenantId: run.tenantId,
    loginId: null,
    action: `people_hr.${what}`,
    entity: target.entity,
    entityId: target.id,
    before: null,
    after: { ...after, operator: run.operator },
  });
}

export const FORMER_STAFF = 'Former staff';

async function readPeople(tx: Db): Promise<PlantPerson[]> {
  const rows = (
    await tx.query(
      `SELECT p.id, p.name, p.team, p.pending, p.active,
              l.id AS login_id, l.username, l.role
         FROM person p
         LEFT JOIN LATERAL (SELECT id, username, role FROM login
                             WHERE person_id = p.id AND NOT shared AND disabled_at IS NULL
                             ORDER BY created_at LIMIT 1) l ON true
        WHERE p.erasure_hash IS NULL
        ORDER BY p.name, p.id`,
    )
  ).rows as Array<{
    id: string;
    name: string;
    team: string;
    pending: boolean;
    active: boolean;
    login_id: string | null;
    username: string | null;
    role: string | null;
  }>;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    team: r.team,
    pending: r.pending,
    active: r.active,
    login: r.login_id ? { id: r.login_id, username: r.username ?? '', role: r.role ?? '' } : null,
  }));
}

/** Moves every row that points at `from` over to `to`. A unique clash throws: nothing is merged half-way. */
async function moveHistory(
  tx: Db,
  from: string,
  to: string,
  moved: Record<string, number>,
): Promise<void> {
  for (const { table, column } of await personColumns(tx)) {
    if (table === 'login') continue; // a duplicate's login is switched off, not handed over
    // Identifiers come from the catalogue, never from input.
    const n =
      (await tx.query(`UPDATE ${table} SET "${column}" = $2 WHERE "${column}" = $1`, [from, to]))
        .rowCount ?? 0;
    if (n > 0) moved[`${table}.${column}`] = (moved[`${table}.${column}`] ?? 0) + n;
  }
}

const roleFor = (designation: string): string =>
  /supervisor|manager/i.test(designation) ? 'supervisor' : 'technician';

async function setLogin(run: Run, personId: string, plan: StaffPlan): Promise<string> {
  const { tx, tenantId, passwordHash } = run;
  const own = plan.keeper?.person.login;
  if (own) {
    await tx.query(
      `UPDATE login SET username = $2, password_hash = $3, must_change_password = true, disabled_at = NULL,
              updated_at = now() WHERE id = $1`,
      [own.id, plan.username, passwordHash],
    );
    await endSessions(tx, [own.id]);
    return `${own.username} -> ${plan.username} (role ${own.role} kept)`;
  }
  const role = roleFor(plan.hr.designation);
  await tx.query(
    `INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared, must_change_password)
     VALUES ($1, $2, $3, $4, $5, false, true)`,
    [tenantId, personId, plan.username, passwordHash, role],
  );
  return `new ${plan.username} (role ${role})`;
}

async function loadStaff(run: Run, plan: StaffPlan): Promise<void> {
  const { tx, tenantId, out } = run;
  const name = displayName(plan.hr.name);
  let personId = plan.keeper?.person.id;
  if (personId) {
    await tx.query(
      `UPDATE person SET name = $2, team = $3, title = $4, employee_code = $5, pending = false, active = true,
              updated_at = now() WHERE id = $1`,
      [personId, name, MAINTENANCE, plan.hr.designation, plan.hr.empId],
    );
    out.changes.push({ kind: 'renamed', text: `${plan.keeper?.person.name} -> ${name}` });
    await note(run, 'renamed', { entity: 'person', id: personId }, { employeeCode: plan.hr.empId });
  } else {
    personId = (
      await tx.query(
        `INSERT INTO person (tenant_id, name, team, title, employee_code)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [tenantId, name, MAINTENANCE, plan.hr.designation, plan.hr.empId],
      )
    ).rows[0].id as string;
    out.changes.push({ kind: 'created', text: name });
    await note(run, 'created', { entity: 'person', id: personId }, { employeeCode: plan.hr.empId });
  }
  for (const dup of plan.duplicates) {
    if (dup.person.login) {
      await tx.query('UPDATE login SET disabled_at = now(), updated_at = now() WHERE id = $1', [
        dup.person.login.id,
      ]);
      await endSessions(tx, [dup.person.login.id]);
    }
    await moveHistory(tx, dup.person.id, personId, out.moved);
    // The row stays, switched off and renamed, so anything that still names it (a stored code) reads right.
    await tx.query(
      `UPDATE person SET name = $2, pending = false, active = false, updated_at = now() WHERE id = $1`,
      [dup.person.id, name],
    );
    out.changes.push({ kind: 'merged', text: `${dup.person.name} into ${name} (${dup.why})` });
    await note(run, 'merged', { entity: 'person', id: dup.person.id }, { into: personId });
  }
  out.changes.push({ kind: 'login', text: await setLogin(run, personId, plan) });
  await note(run, 'login', { entity: 'person', id: personId }, { username: plan.username });
}

/** The plant's cell named with this number ("Cell 4", "CELL-4"), from the machines; null when none or several fit. */
async function cellNamed(tx: Db, n: number): Promise<string | null> {
  const cells = (
    await tx.query(`SELECT DISTINCT cell FROM machine WHERE cell ~ $1 ORDER BY cell`, [
      `^[^0-9]*0*${n}$`,
    ])
  ).rows as Array<{ cell: string }>;
  return cells.length === 1 ? (cells[0]?.cell ?? null) : null;
}

async function nameCodes(run: Run, plan: Plan): Promise<void> {
  for (const { person, hr } of plan.namedCodes) {
    await run.tx.query('UPDATE person SET name = $2, updated_at = now() WHERE id = $1', [
      person.id,
      displayName(hr.name),
    ]);
    run.out.changes.push({ kind: 'named-code', text: `${person.name} -> ${displayName(hr.name)}` });
    await note(run, 'named_code', { entity: 'person', id: person.id }, { code: person.name });
  }
}

async function switchOff(run: Run, person: PlantPerson): Promise<void> {
  await run.tx.query(
    'UPDATE login SET disabled_at = now(), updated_at = now() WHERE person_id = $1 AND disabled_at IS NULL',
    [person.id],
  );
  if (person.login) await endSessions(run.tx, [person.login.id]);
  await run.tx.query('UPDATE person SET active = false, updated_at = now() WHERE id = $1', [
    person.id,
  ]);
}

async function unlisted(run: Run, plan: Plan, switchOffUnlisted: boolean): Promise<void> {
  for (const person of plan.unlisted) {
    const who = `${person.name} (${person.login?.username})`;
    if (switchOffUnlisted) await switchOff(run, person);
    run.out.changes.push(
      switchOffUnlisted
        ? { kind: 'switched-off', text: who }
        : { kind: 'left', text: `${who} not on the roll` },
    );
  }
}

/** A cell's reporting phone was made a person: it becomes a shared login of that cell again, asking who uses it. */
async function cellPhones(run: Run, plan: Plan): Promise<void> {
  for (const { person, cellNumber } of plan.cellPhones) {
    const login = person.login;
    if (!login) continue;
    const cell = await cellNamed(run.tx, cellNumber);
    await run.tx.query(
      'UPDATE login SET person_id = NULL, shared = true, cell = $2, updated_at = now() WHERE id = $1',
      [login.id, cell],
    );
    await endSessions(run.tx, [login.id]);
    await run.tx.query(
      'UPDATE person SET name = $2, pending = false, active = false, updated_at = now() WHERE id = $1',
      [person.id, `Cell ${cellNumber} floor phone`],
    );
    await note(run, 'cell_phone', { entity: 'login', id: login.id }, { shared: true, cell });
    run.out.changes.push({
      kind: 'cell-phone',
      text: `${login.username} shared, cell ${cell ?? '(none: set it in Settings)'}`,
    });
  }
}

async function formerStaff(run: Run, plan: Plan): Promise<void> {
  if (plan.unknownCodes.length === 0) return;
  await run.tx.query(
    'UPDATE person SET name = $2, active = false, updated_at = now() WHERE id = ANY($1::uuid[])',
    [plan.unknownCodes.map((p) => p.id), FORMER_STAFF],
  );
  run.out.changes.push({
    kind: 'former-staff',
    text: `${plan.unknownCodes.length} old-workbook codes`,
  });
}

async function loadExtras(run: Run, plan: Plan, opts: LoadOptions): Promise<void> {
  await nameCodes(run, plan);
  await unlisted(run, plan, opts.switchOffUnlisted === true);
  if (opts.cellPhones) await cellPhones(run, plan);
  if (opts.formerStaff) await formerStaff(run, plan);
}

class DryRun extends Error {}

export async function loadPeople(
  pool: Pool,
  tenantId: string,
  roll: readonly HrRow[],
  opts: LoadOptions,
): Promise<LoadResult> {
  const out: LoadResult = { applied: false, changes: [], moved: {} };
  const password = opts.defaultPassword ?? '';
  if (opts.apply) {
    const problem = passwordProblem(password, 'CEPL');
    if (problem) throw new Error(`the default password is refused: ${problem}`);
  }
  // A dry run hashes a throwaway: the real password is never needed to see the plan.
  const passwordHash = await hashPassword(opts.apply ? password : `dry-run-${Date.now()}-only`);
  try {
    await withTenant(pool, tenantId, async (tx) => {
      const run: Run = { tx, tenantId, passwordHash, operator: opts.operator, out };
      const plan = planPeople(roll, await readPeople(tx), opts.answers);
      for (const staff of plan.staff) {
        if (staff.waiting) {
          const asks = [staff.keeper, ...staff.duplicates]
            .filter((m) => m?.certainty === 'confirm')
            .map((m) => m?.person.name);
          out.changes.push({
            kind: 'waiting',
            text: `${staff.username} ${displayName(staff.hr.name)}: confirm ${asks.join(', ') || 'shared match'}`,
          });
          continue;
        }
        await loadStaff(run, staff);
      }
      await loadExtras(run, plan, opts);
      if (!opts.apply) throw new DryRun();
    });
    out.applied = true;
  } catch (error) {
    if (!(error instanceof DryRun)) throw error;
  }
  return out;
}

export function resultLines(result: LoadResult): string[] {
  const head = result.applied ? 'APPLIED' : 'DRY RUN (nothing written)';
  const moved = Object.entries(result.moved).map(([k, n]) => `  moved ${n} ${k}`);
  return [head, ...result.changes.map((c) => `${c.kind.padEnd(13)} ${c.text}`), ...moved];
}
