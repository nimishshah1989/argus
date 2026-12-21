import type { Pool, PoolClient } from 'pg';
import { passwordProblem } from '@uptimo/domain';
import { withTenant } from '@uptimo/db';
import {
  disableLogin,
  disableLoginsOfPerson,
  endSessions,
  hashPassword,
  insertRollLogin,
  insertRollPerson,
  keepRollPerson,
  movePersonRows,
  renamePerson,
  restartLogin,
  retirePeople,
  rollPeople,
  shareLogin,
  switchOffPerson,
} from '../modules/identity/index.js';
import { audit } from '../modules/ops/index.js';
import { cellNamed } from '../modules/plant/index.js';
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

export const FORMER_STAFF = 'Former staff';

type Db = Pick<PoolClient, 'query'>;

/** One run: the transaction, the plant, the hashed default password, who ran it and what was done. */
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

const roleFor = (designation: string): string =>
  /supervisor|manager/i.test(designation) ? 'supervisor' : 'technician';

async function setLogin(run: Run, personId: string, plan: StaffPlan): Promise<string> {
  const own = plan.keeper?.person.login;
  if (own) {
    await restartLogin(run.tx, own.id, plan.username, run.passwordHash);
    await endSessions(run.tx, [own.id]);
    return `${own.username} -> ${plan.username} (role ${own.role} kept)`;
  }
  const role = roleFor(plan.hr.designation);
  await insertRollLogin(
    run.tx,
    run.tenantId,
    { personId, username: plan.username, role },
    run.passwordHash,
  );
  return `new ${plan.username} (role ${role})`;
}

async function keepOrCreate(run: Run, plan: StaffPlan, name: string): Promise<string> {
  const fields = {
    name,
    team: MAINTENANCE,
    title: plan.hr.designation,
    employeeCode: plan.hr.empId,
  };
  const kept = plan.keeper?.person;
  if (kept) await keepRollPerson(run.tx, kept.id, fields);
  const personId = kept?.id ?? (await insertRollPerson(run.tx, run.tenantId, fields));
  run.out.changes.push(
    kept ? { kind: 'renamed', text: `${kept.name} -> ${name}` } : { kind: 'created', text: name },
  );
  await note(
    run,
    kept ? 'renamed' : 'created',
    { entity: 'person', id: personId },
    { employeeCode: plan.hr.empId },
  );
  return personId;
}

async function loadStaff(run: Run, plan: StaffPlan): Promise<void> {
  const name = displayName(plan.hr.name);
  const personId = await keepOrCreate(run, plan, name);
  for (const dup of plan.duplicates) {
    if (dup.person.login) {
      await disableLogin(run.tx, dup.person.login.id);
      await endSessions(run.tx, [dup.person.login.id]);
    }
    const moved = await movePersonRows(run.tx, dup.person.id, personId);
    for (const [k, n] of Object.entries(moved)) run.out.moved[k] = (run.out.moved[k] ?? 0) + n;
    await retirePeople(run.tx, [dup.person.id], name);
    run.out.changes.push({ kind: 'merged', text: `${dup.person.name} into ${name} (${dup.why})` });
    await note(run, 'merged', { entity: 'person', id: dup.person.id }, { into: personId });
  }
  run.out.changes.push({ kind: 'login', text: await setLogin(run, personId, plan) });
  await note(run, 'login', { entity: 'person', id: personId }, { username: plan.username });
}

async function nameCodes(run: Run, plan: Plan): Promise<void> {
  for (const { person, hr } of plan.namedCodes) {
    await renamePerson(run.tx, person.id, displayName(hr.name));
    run.out.changes.push({ kind: 'named-code', text: `${person.name} -> ${displayName(hr.name)}` });
    await note(run, 'named_code', { entity: 'person', id: person.id }, { code: person.name });
  }
}

async function switchOff(run: Run, person: PlantPerson): Promise<void> {
  await disableLoginsOfPerson(run.tx, person.id);
  if (person.login) await endSessions(run.tx, [person.login.id]);
  await switchOffPerson(run.tx, person.id);
  await note(run, 'switched_off', { entity: 'person', id: person.id }, { active: false });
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
    await shareLogin(run.tx, login.id, cell);
    await endSessions(run.tx, [login.id]);
    await retirePeople(run.tx, [person.id], `Cell ${cellNumber} floor phone`);
    await note(run, 'cell_phone', { entity: 'login', id: login.id }, { shared: true, cell });
    run.out.changes.push({
      kind: 'cell-phone',
      text: `${login.username} shared, cell ${cell ?? '(none: set it in Settings)'}`,
    });
  }
}

async function formerStaff(run: Run, plan: Plan): Promise<void> {
  if (plan.unknownCodes.length === 0) return;
  await retirePeople(
    run.tx,
    plan.unknownCodes.map((p) => p.id),
    FORMER_STAFF,
  );
  for (const p of plan.unknownCodes)
    await note(run, 'former_staff', { entity: 'person', id: p.id }, { code: p.name });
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

function waitingLine(staff: StaffPlan): Change {
  const asks = [staff.keeper, ...staff.duplicates]
    .filter((m) => m?.certainty === 'confirm')
    .map((m) => m?.person.name);
  return {
    kind: 'waiting',
    text: `${staff.username} ${displayName(staff.hr.name)}: confirm ${asks.join(', ') || 'shared match'}`,
  };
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
      const plan = planPeople(roll, await rollPeople(tx), opts.answers);
      for (const staff of plan.staff) {
        if (staff.waiting) out.changes.push(waitingLine(staff));
        else await loadStaff(run, staff);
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
