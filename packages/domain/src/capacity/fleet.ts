import { isProduction } from '../analytics/machine-facts.js';
import {
  modelKey,
  type CapacityMachine,
  type MachineModel,
  type Size,
  type SizeStep,
  type StoppedMachine,
} from '@uptimo/shared/machine-specs';
import { hoursIn, type Period } from '../analytics/availability.js';
import { breakdownLog, effectiveHours, isPm } from '../analytics/rows.js';
import type { EngineData, MachineRow } from '../analytics/types.js';
import { covers, sameSize, sizeArea, sizeOf } from './size.js';

/**
 * The fleet by size and the capacity at risk (ADR 0280): pure, from the plant's load and its confirmed model specs.
 * A machine's backups are machines of the same kind (the plant's category) whose size covers its own; a machine of
 * another kind is never counted, and a machine with no size counts for nothing. There is no production load in the
 * data, so nothing here is "spare capacity": hours lost are breakdown and PM hours against the hours available.
 */

const OPEN = new Set(['open', 'working', 'waiting']);

/** The model a machine's `model` text names, by key or by one of the model's other spellings. */
export function modelIndex(models: readonly MachineModel[]): Map<string, MachineModel> {
  const index = new Map<string, MachineModel>();
  for (const model of models) {
    for (const alias of model.aliases) index.set(modelKey(alias), model);
  }
  // A model's own key wins over another model's alias of the same spelling.
  for (const model of models) index.set(model.key, model);
  return index;
}

export function modelOfMachine(
  machine: Pick<MachineRow, 'model'>,
  index: ReadonlyMap<string, MachineModel>,
): MachineModel | null {
  const key = modelKey(machine.model);
  return key === '' ? null : (index.get(key) ?? null);
}

export interface CapacityInput {
  data: EngineData;
  models: readonly MachineModel[];
  /** The plant's production hours a year per machine: hours a day times working days. */
  annualHours: number;
  period: Period;
}

export interface Capacity {
  machines: CapacityMachine[];
  steps: SizeStep[];
  stopped: StoppedMachine[];
}

type Sized = { machine: MachineRow; model: MachineModel; size: Size };

const kindOf = (machine: Pick<MachineRow, 'category'>): string => (machine.category ?? '').trim();

function stoppedIds(data: CapacityInput['data']): Set<string> {
  return new Set(
    data.tickets
      .filter((t) => t.kind === 'stopped' && OPEN.has(t.status) && t.machineId !== null)
      .map((t) => t.machineId as string),
  );
}

/** The machines that can take a part of `size`: same kind, size covering it. */
const ableFor = (sized: readonly Sized[], kind: string, size: Size): Sized[] =>
  sized.filter((s) => kindOf(s.machine) === kind && covers(s.size, size));

function hoursOf(input: CapacityInput, ids: ReadonlySet<string>) {
  const { period } = input;
  let breakdown = 0;
  let pm = 0;
  for (const row of breakdownLog(input.data)) {
    const report = row.report;
    if (!ids.has(report.machineId) || report.date < period.from || report.date > period.to)
      continue;
    if (isPm(row)) pm += effectiveHours(report);
    else breakdown += effectiveHours(report);
  }
  return { breakdown, pm };
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

function stepsOf(input: CapacityInput, sized: readonly Sized[]): SizeStep[] {
  const groups: { kind: string; size: Size; members: Sized[] }[] = [];
  for (const s of sized) {
    const kind = kindOf(s.machine);
    const group = groups.find((g) => g.kind === kind && sameSize(g.size, s.size));
    if (group) group.members.push(s);
    else groups.push({ kind, size: s.size, members: [s] });
  }
  const machines = new Map(input.data.machines.map((m) => [m.id, m]));
  return groups
    .sort((a, b) => a.kind.localeCompare(b.kind) || sizeArea(b.size) - sizeArea(a.size))
    .map((g) => {
      const ids = new Set(g.members.map((s) => s.machine.id));
      const hours = hoursOf(input, ids);
      const available = [...ids].reduce(
        (sum, id) => sum + hoursIn(machines.get(id)!, input.annualHours, input.period),
        0,
      );
      return {
        category: g.kind,
        size: g.size,
        models: [...new Set(g.members.map((s) => s.model.name))].sort(),
        machineIds: [...ids],
        ableIds: ableFor(sized, g.kind, g.size).map((s) => s.machine.id),
        availableHours: round1(available),
        breakdownHours: round1(hours.breakdown),
        pmHours: round1(hours.pm),
      };
    });
}

function stoppedOf(
  input: CapacityInput,
  sized: readonly Sized[],
  down: ReadonlySet<string>,
): StoppedMachine[] {
  const fleet = new Set(input.data.machines.map((m) => m.id));
  const byId = new Map(sized.map((s) => [s.machine.id, s]));
  return input.data.tickets
    .filter(
      (t) =>
        t.kind === 'stopped' &&
        OPEN.has(t.status) &&
        t.machineId !== null &&
        fleet.has(t.machineId),
    )
    .map((t) => {
      const own = byId.get(t.machineId as string);
      const backups = own
        ? ableFor(sized, kindOf(own.machine), own.size)
            .filter((s) => s.machine.id !== own.machine.id && !down.has(s.machine.id))
            .map((s) => s.machine.id)
        : null;
      return {
        ticketId: t.id,
        ref: t.ref,
        machineId: t.machineId as string,
        reportedAt: t.reportedAt,
        backupIds: backups,
      };
    })
    .sort(
      (a, b) =>
        (a.backupIds?.length ?? Infinity) - (b.backupIds?.length ?? Infinity) ||
        a.reportedAt.localeCompare(b.reportedAt),
    );
}

/** The production fleet (CNC machines the plant counts in production, not scrapped), its sizes and hours lost in the period, and its open breakdowns ranked by how few backups they have. */
export function capacityOf(input: CapacityInput): Capacity {
  const fleet = input.data.machines.filter((m) => m.status !== 'scrapped' && isProduction(m));
  const index = modelIndex(input.models);
  const down = stoppedIds(input.data);
  const sized: Sized[] = [];
  const machines = fleet.map((machine): CapacityMachine => {
    const model = modelOfMachine(machine, index);
    const size = model ? sizeOf(model) : null;
    if (model && size) sized.push({ machine, model, size });
    return {
      id: machine.id,
      code: machine.code,
      category: machine.category,
      model: machine.model,
      modelKey: model?.key ?? null,
      status: machine.status === 'idle' ? 'idle' : 'active',
      stopped: down.has(machine.id),
    };
  });
  const scoped = { ...input, data: { ...input.data, machines: fleet } };
  return { machines, steps: stepsOf(scoped, sized), stopped: stoppedOf(scoped, sized, down) };
}
