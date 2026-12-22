import type { FiguresReply } from '@uptimo/shared/analytics';
import type { Machine, Person } from '@uptimo/shared/config';
import type { Ticket } from '@uptimo/shared/replies';
import { machineIdOf, machineRecord, type MachineRecord } from '../../analytics/machine-record.js';
import { reliabilityOf } from '../../analytics/reliability-values.js';
import { sentence } from '../figures/point.js';
import { dayText, machineChip, sourceLine, type Translate } from '../figures/read.js';
import { commonWords } from '../figures/words.js';
import {
  movesBlock,
  nameplateFacts,
  recordBlocks,
  SPARES_MEANING,
  takeawaysOf,
  openBreakdown,
  tasksBlock,
} from './blocks.js';
import { drillOf, number } from './format.js';
import { historyBlock, peopleBlock, statusOf, type MachineLog } from './history.js';
import { keyFiguresOf, kpisOf } from './kpis.js';
import { reliabilityBlock, sparesBlock } from './reliability.js';
import type { MachinePageModel, MachineWorkModel } from './model.js';

/** What the plant holds beside the engine's reply: its machine list, this machine's open tickets, its time zone. */
export type MachineFacts = {
  /** The route's id: the machine's id, or its code (a drawer's link names the code). */
  param: string;
  machines: readonly Pick<Machine, 'id' | 'code' | 'category' | 'cell'>[];
  /** Null when the tickets could not be read. */
  tickets: readonly Ticket[] | null;
  /** The machine's tickets of every status, the most recently touched first; null (or left out) when they could not be read. */
  log?: MachineLog | null;
  /** The plant's people, for the names on the breakdowns. */
  people?: readonly Pick<Person, 'id' | 'name'>[];
  timeZone: string;
};

/** Who the machine is: its code, its type and its cell, from the engine's record and then the plant's list. */
function whoOf(
  known: Pick<Machine, 'code'> & Partial<Pick<Machine, 'category' | 'cell'>>,
  listed: Pick<Machine, 'category' | 'cell'> | undefined,
) {
  const code = known.code;
  const type = known.category ?? listed?.category ?? '';
  const cell = known.cell ?? listed?.cell ?? null;
  return {
    type,
    cell,
    machine: {
      code,
      chip: machineChip(code, type),
      type,
      cell: cell ? ({ kind: 'cell', id: cell, label: cell } as const) : null,
    },
  };
}

/** The line under the verdict: the day the figures are for, the type and the cell. */
function contextOf(asOf: string, who: { type: string; cell: string | null }, t: Translate): string {
  return [t('analytics.asOf', { date: dayText(asOf) }), who.type, who.cell]
    .filter((part) => part !== null && part !== '')
    .join(' · ');
}

/** The reliability block for this machine, and the one line to print when the engine has none (not computed, or not held). */
function reliabilityFor(reply: Pick<FiguresReply, 'figures'>, machineId: string, t: Translate) {
  const figure = reply.figures.find((candidate) => candidate.key === 'reliability');
  const ready = figure?.status === 'ready';
  return {
    view: ready ? reliabilityOf(figure.value, machineId) : null,
    note: t(ready ? 'analytics.machine.notAvailable' : 'analytics.notComputed'),
  };
}

/** What has gone wrong: the last breakdown and the most frequent problem, with the way to every breakdown. */
function breakdownsBlock(
  record: MachineRecord,
  machineId: string,
  t: Translate,
): MachinePageModel['breakdowns'] {
  const none = t('analytics.machine.notAvailable');
  const bd = record.breakdowns;
  const title = t('analytics.machine.breakdowns');
  return {
    title,
    facts: [
      {
        id: 'last',
        label: t('analytics.machine.lastBreakdown'),
        value: bd?.lastOn ? dayText(bd.lastOn) : none,
      },
      {
        id: 'top',
        label: t('analytics.machine.topProblem'),
        value: bd?.topProblem?.problem ?? none,
      },
    ],
    drill: drillOf({ machineId, part: 'breakdowns', ids: record.drills.breakdowns }, title, t),
  };
}

/** The state of health in one sentence: what the breakdowns have cost and how long a repair takes. */
function verdictOf(
  record: MachineRecord,
  context: string,
  t: Translate,
): MachinePageModel['verdict'] {
  const bd = record.breakdowns;
  const code = record.machine.code;
  const unit = t('analytics.machine.unit.hours');
  return {
    headline:
      bd?.count != null && bd.hours != null && bd.mttr != null
        ? sentence(t('v2t.mp.headline'), {
            code,
            count: number(bd.count, 0),
            hours: `${number(bd.hours, 2)} ${unit}`,
            mttr: `${number(bd.mttr, 2)} ${unit}`,
          })
        : sentence(t('v2t.mp.headlineNone'), { code }),
    why: [[{ text: t('v2t.mp.why1') }], [{ text: t('v2t.mp.why2') }]],
    context,
  };
}

/**
 * The work on one machine from the plant's own tickets and lists, with no engine figure in it: what a login that does
 * not read analytics sees, and the first half of the full page. `today` is the plant's day the lists are read on.
 */
function workOf(
  who: { id: string; machine: Omit<MachineWorkModel['machine'], 'id'> },
  facts: MachineFacts,
  at: { today: string; figures: boolean },
  t: Translate,
): MachineWorkModel {
  const { today } = at;
  const words = commonWords(t);
  const names = (id: string | null) => facts.people?.find((p) => p.id === id)?.name ?? null;
  const log = facts.log ?? null;
  const tasks = tasksBlock(facts.tickets, { asOf: today, timeZone: facts.timeZone }, t);
  const breakdown = openBreakdown(facts.tickets);
  return {
    machine: { id: who.id, ...who.machine },
    status: statusOf(facts.tickets, breakdown, t),
    timeZone: facts.timeZone,
    tasks,
    breakdown,
    history: historyBlock(log, { names, timeZone: facts.timeZone }, t),
    people: peopleBlock(log, names, t),
    takeaways: takeawaysOf(null, tasks, t),
    source: at.figures ? sourceLine(words.source, today) : null,
    words: { why: words.why, seeRows: t('analytics.machine.seeRows') },
  };
}

/**
 * The work alone, for a login that does not read analytics (ADR 0085): the machine as the plant lists it and its
 * tickets. Null when the plant lists no such machine.
 */
/**
 * The machine a page address names: its id or its code, or a report's printed machine cell ("HC-02 HC300", the code then
 * its model), which names the machine whose code it starts with. Without this a report's machine link opened "no page".
 */
export function machineOf<M extends Pick<Machine, 'id' | 'code'>>(
  machines: readonly M[],
  param: string,
): M | undefined {
  const exact = machines.find((m) => m.id === param || m.code === param);
  if (exact) return exact;
  const printed = param.trim();
  return machines
    .filter((m) => m.code !== '' && printed.startsWith(`${m.code} `))
    .sort((a, b) => b.code.length - a.code.length)[0];
}

export function machineWorkModel(
  facts: MachineFacts,
  today: string,
  t: Translate,
): MachineWorkModel | null {
  const machine = machineOf(facts.machines, facts.param);
  if (!machine) return null;
  return workOf(
    { id: machine.id, machine: whoOf(machine, machine).machine },
    facts,
    { today, figures: false },
    t,
  );
}

/**
 * One machine's page from the engine's reply and what the plant holds. Null when the engine has no page for the machine
 * (the figure is not computed, or holds no record for it): the screen then says so instead of inventing one.
 */
export function machinePageModel(
  reply: Pick<FiguresReply, 'asOf' | 'figures'>,
  facts: MachineFacts,
  t: Translate,
): MachinePageModel | null {
  const machine = machineOf(facts.machines, facts.param);
  const page = reply.figures.find((figure) => figure.key === 'machine-page');
  // A machine off the plant's list is still found by its code in the engine's own record.
  const machineId = machine?.id ?? machineIdOf(page?.value, facts.param);
  const record = page?.status === 'ready' ? machineRecord(page.value, machineId) : null;
  if (record === null) return null;
  const { view, note } = reliabilityFor(reply, machineId, t);
  const nameplate = t('analytics.machine.nameplate');
  const who = whoOf(record.machine, machine);
  const listed = sparesBlock(view, note, machineId, t);
  const spares = {
    ...listed,
    table: listed.table && { ...listed.table, meaning: SPARES_MEANING },
  };
  const work = workOf(
    { id: machineId, machine: who.machine },
    facts,
    { today: reply.asOf, figures: true },
    t,
  );
  return {
    ...work,
    verdict: verdictOf(record, contextOf(reply.asOf, who, t), t),
    kpis: kpisOf(record, { page: page?.value, asOf: reply.asOf }, machineId, t),
    keyFigures: keyFiguresOf(record, { page: page?.value, asOf: reply.asOf }, machineId, t),
    breakdowns: breakdownsBlock(record, machineId, t),
    reliability: reliabilityBlock(view, note, machineId, t),
    spares,
    moves: movesBlock(record, machineId, t),
    nameplate: {
      title: nameplate,
      facts: nameplateFacts(record, t),
      none: t('analytics.machine.notAvailable'),
      drill: drillOf({ machineId, part: 'machine', ids: [machineId] }, nameplate, t),
    },
    ...recordBlocks(record, machineId, t),
    takeaways: takeawaysOf(spares, work.tasks, t),
  };
}
