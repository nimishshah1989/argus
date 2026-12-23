import type { PoolClient } from 'pg';
import { pmWorkingDayFrom, type ActorContext } from '@uptimo/domain';
import { canTickPmCheck } from '@uptimo/domain/pm-checks';
import {
  isPmCheck,
  pmNextDue,
  type PmCheckItem,
  type PmChecklistItem,
  type PmCheckPoint,
  type PmChecksReply,
} from '@uptimo/shared';
import { refuse, type Refusal } from '../../kernel/index.js';
import { peopleByIds, tenantInfo } from '../identity/index.js';
import { audit } from '../ops/index.js';
import {
  machinesByIds,
  recordPmCompletion,
  typedPmPlans,
  type MachineTypedPlan,
} from '../plant/index.js';
import { isRefusal, type PmEnv } from './core.js';
import { checksBetween, insertCheck, type CheckRow } from './repo/checks.js';

const UNKNOWN_CHECK = refuse(404, 'not_found', 'This machine has no such check');
const NOT_DUE = refuse(409, 'conflict', 'This check is not due yet');
const UNKNOWN_POINT = refuse(422, 'validation', 'This check has no such point', 'notOk');
const doneAlready = (name: string): Refusal =>
  refuse(409, 'conflict', `${name || 'Somebody'} already did this check today`);

/** Who asks, and in which plant's transaction. */
interface Reader {
  client: PoolClient;
  tenantId: string;
  actor: ActorContext;
}
type Machine = { code: string; cell: string | null };

const labelOf = (item: PmChecklistItem): string => item.label ?? `Point ${item.point}`;
const pointsOf = (plan: MachineTypedPlan): { id: string; label: string }[] =>
  (plan.checklist as PmChecklistItem[]).map((item) => ({ id: item.id, label: labelOf(item) }));
const keyOf = (one: { machineId: string; typeId: string }): string =>
  `${one.machineId} ${one.typeId}`;

/** Every check of the plant this login may tick, with its machine. */
async function ticksOf(
  { client, tenantId, actor }: Reader,
  machineId?: string,
): Promise<{ plan: MachineTypedPlan; machine: Machine }[]> {
  const plans = (await typedPmPlans(client, tenantId, machineId ? [machineId] : undefined)).filter(
    (plan) =>
      plan.ownActive && isPmCheck({ doneBy: plan.type.doneBy, intervalDays: plan.intervalDays }),
  );
  const ids = [...new Set(plans.map((plan) => plan.machineId))];
  const machines = new Map(
    (await machinesByIds(client, tenantId, ids)).map((one) => [one.id, one]),
  );
  return plans.flatMap((plan) => {
    const machine = machines.get(plan.machineId);
    return machine && canTickPmCheck(actor, plan.type.doneBy, machine.cell)
      ? [{ plan, machine }]
      : [];
  });
}

function itemOf(
  one: { plan: MachineTypedPlan; machine: Machine },
  day: { today: string; timeZone: string },
  tick: { row: CheckRow; by: string } | undefined,
): PmCheckItem | null {
  const { plan, machine } = one;
  const due = pmNextDue({ ...plan, createdAt: plan.createdAt.toISOString() }, day.timeZone);
  if (!tick && (due === null || due > day.today)) return null;
  return {
    machineId: plan.machineId,
    machineCode: machine.code,
    cell: machine.cell,
    typeId: plan.type.id,
    name: plan.type.name,
    doneBy: plan.type.doneBy,
    standardMinutes: plan.standardMinutes ?? null,
    // A check due on a day off is due the next working day, so Monday's is not late.
    dueOn: tick ? day.today : pmWorkingDayFrom(due!),
    points: pointsOf(plan),
    done: tick
      ? {
          by: tick.by,
          at: tick.row.at.toISOString(),
          notOk: tick.row.points.filter((point) => !point.ok).map((point) => point.label),
        }
      : null,
  };
}

/** Today's ticks by machine and type, with the name of who did each. */
async function ticksToday(reader: Reader, today: string) {
  const rows = await checksBetween(reader.client, reader.tenantId, { from: today, to: today });
  const people = await peopleByIds(reader.client, reader.tenantId, [
    ...new Set(rows.map((row) => row.byPersonId)),
  ]);
  const names = new Map(people.map((person) => [person.id, person.name]));
  return new Map(
    rows.map((row) => [keyOf(row), { row, by: names.get(row.byPersonId) ?? '' }] as const),
  );
}

async function itemsOf(reader: Reader, today: string, machineId?: string): Promise<PmCheckItem[]> {
  const ticks = await ticksOf(reader, machineId);
  if (ticks.length === 0) return [];
  const { time_zone: timeZone } = await tenantInfo(reader.client, reader.tenantId);
  const done = await ticksToday(reader, today);
  return ticks.flatMap((one) => {
    const key = keyOf({ machineId: one.plan.machineId, typeId: one.plan.type.id });
    return itemOf(one, { today, timeZone }, done.get(key)) ?? [];
  });
}

/** `GET /pm/checks`: today's checks this login may tick, the ones to do first, by machine code. */
export async function checksFor(reader: Reader, today: string): Promise<PmChecksReply> {
  const items = await itemsOf(reader, today);
  const byMachine = (a: PmCheckItem, b: PmCheckItem) =>
    Number(a.done !== null) - Number(b.done !== null) ||
    a.machineCode.localeCompare(b.machineCode, undefined, { numeric: true }) ||
    a.name.localeCompare(b.name);
  return { today, cell: reader.actor.cell ?? null, items: items.sort(byMachine) };
}

/** Each point as it was answered, or the refusal when one named is not on the check. */
function answered(plan: MachineTypedPlan, notOk: readonly string[]): PmCheckPoint[] | Refusal {
  const points = pointsOf(plan);
  const known = new Set(points.map((point) => point.id));
  if (notOk.some((id) => !known.has(id))) return UNKNOWN_POINT;
  return points.map((point) => ({ ...point, ok: !notOk.includes(point.id) }));
}

/**
 * The check is done now, by this person. The first tick of the day stands: the same person sending it again (a retry)
 * gets it back, anybody else is told who did it. The plan's last done day moves with it, so its next due day does too.
 */
export async function tickCheck(
  env: PmEnv,
  reader: Reader,
  input: { machineId: string; typeId: string; notOk: readonly string[]; personId: string },
): Promise<PmCheckItem | Refusal> {
  const { client, tenantId } = reader;
  const find = async () =>
    (await itemsOf(reader, env.today, input.machineId)).find(
      (item) => item.typeId === input.typeId,
    );
  const one = (await ticksOf(reader, input.machineId)).find(
    (tick) => tick.plan.type.id === input.typeId,
  );
  if (!one) return UNKNOWN_CHECK;
  const before = await find();
  if (!before) return NOT_DUE;
  const points = answered(one.plan, input.notOk);
  if (isRefusal(points)) return points;
  const { machineId, typeId, personId: byPersonId } = input;
  const row = { machineId, typeId, doneOn: env.today, byPersonId, points };
  if (!(await insertCheck(client, tenantId, row))) {
    const earlier = (await ticksToday(reader, env.today)).get(keyOf(row));
    if (earlier?.row.byPersonId !== byPersonId) return doneAlready(earlier?.by ?? '');
    return (await find())!;
  }
  await recordPmCompletion(client, tenantId, {
    planId: one.plan.id,
    doneOn: env.today,
    meter: null,
  });
  await audit.record(client, {
    tenantId,
    loginId: env.actor.loginId,
    supportGrantId: env.actor.supportGrantId,
    action: 'machine.pm_check',
    entity: 'machine',
    entityId: machineId,
    before: null,
    after: { typeId, byPersonId, points: points.length, notOk: input.notOk.length },
  });
  return (await find())!;
}
