import type { Pool } from 'pg';
import {
  SETUP_MUST_STEPS,
  SETUP_TARGETS_SETTING,
  SETUP_WORKBOOK_STEPS,
  setupTargetsSchema,
  type SetupListProgress,
  type SetupTargets,
  type SetupTemplateStep,
  type SetupWorkbookProgress,
} from '@uptimo/shared';
import { withTenant, type AuthContext } from '../../../../kernel/index.js';
import { pmPlanCoverage, setting } from '../../../plant/index.js';
import { lastSetupLoads, setupRowsToFix } from '../../repo.js';
import { STEP_RUNNERS } from '../steps.js';

/** What the database says, list by list; everything else is worked out from it by `workOut`. */
export interface ProgressFacts {
  targets: SetupTargets | null;
  counts: Partial<Record<SetupTemplateStep, number>>;
  pm: { machines: number; covered: number; typesWithout: string[] };
  toFix: Map<string, number>;
  loaded: Map<string, string>;
}

const pct = (done: number, total: number): number =>
  total <= 0 ? 100 : Math.min(100, Math.floor((done / total) * 100));

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function counted(
  done: number,
  total: number | null | undefined,
  noun: [string, string],
): Pick<SetupListProgress, 'total' | 'percent' | 'state' | 'missing'> {
  if (total === null || total === undefined)
    return {
      total: null,
      percent: null,
      state: done > 0 ? 'no-total' : 'empty',
      missing: `Say how many ${noun[1]} you have under "Your company"`,
    };
  const percent = pct(done, total);
  const left = Math.max(0, total - done);
  return {
    total,
    percent,
    state: percent >= 100 ? 'done' : done > 0 ? 'partial' : 'empty',
    missing: left > 0 ? `${plural(left, noun[0], noun[1])} still to add` : '',
  };
}

function pmLine(
  pm: ProgressFacts['pm'],
  said: number | null | undefined,
): Pick<SetupListProgress, 'done' | 'total' | 'percent' | 'state' | 'missing'> {
  const { machines, covered, typesWithout } = pm;
  // Counted over the machines the company said it has, or over those held if more: one machine of 40 with a plan
  // is not "1 of 1".
  const total = Math.max(said ?? 0, machines);
  const percent = total === 0 ? 0 : pct(covered, total);
  const state = total > 0 && percent >= 100 ? 'done' : covered > 0 ? 'partial' : 'empty';
  const missing =
    machines === 0
      ? 'Add machines first'
      : typesWithout.length
        ? `No PM plan yet for ${typesWithout.join(', ')}`
        : covered < total
          ? 'Plans cover every machine added so far'
          : '';
  return { done: covered, total, percent, state, missing };
}

function listLine(done: number, notKept: boolean) {
  if (notKept) return { total: null, percent: 100, state: 'not-kept' as const, missing: '' };
  return {
    total: null,
    percent: done > 0 ? 100 : 0,
    state: done > 0 ? ('done' as const) : ('empty' as const),
    missing: done > 0 ? '' : 'Nothing added yet',
  };
}

/** One list's line on the progress page (ADR 0361). */
function line(step: SetupTemplateStep, facts: ProgressFacts): SetupListProgress {
  const done = facts.counts[step] ?? 0;
  const base = {
    step,
    must: SETUP_MUST_STEPS.includes(step),
    done,
    toFix: facts.toFix.get(step) ?? 0,
    lastLoadedAt: facts.loaded.get(step) ?? null,
  };
  const { targets } = facts;
  if (step === 'machines')
    return { ...base, ...counted(done, targets?.machines, ['machine', 'machines']) };
  if (step === 'people')
    return { ...base, ...counted(done, targets?.people, ['person', 'people']) };
  if (step === 'pm-plans') return { ...base, ...pmLine(facts.pm, facts.targets?.machines) };
  return { ...base, ...listLine(done, targets?.notKept.includes(step) ?? false) };
}

/**
 * The rows setup still needs, counted one by one (ADR 0361 rule 6): each total answered, one segment, one shift, every
 * machine and person the company said it has, and a PM plan over every machine. Segments and shifts are a row each, so
 * loading one machine of 40 moves the figure by about 1%, not a list's sixth. With a total missing the figure is 0: the
 * rows to count against are not known.
 */
function overall(lists: SetupListProgress[], facts: ProgressFacts): number {
  const machines = facts.targets?.machines;
  const people = facts.targets?.people;
  if (machines == null || people == null) return 0;
  const of = (step: SetupTemplateStep) => lists.find((l) => l.step === step)!;
  const capped = (done: number, total: number) => Math.min(done, total);
  const pmTotal = Math.max(machines, facts.pm.machines);
  const parts: [number, number][] = [
    [2, 2],
    [of('segments').done > 0 ? 1 : 0, 1],
    [of('shifts').done > 0 ? 1 : 0, 1],
    [capped(of('machines').done, machines), machines],
    [capped(of('people').done, people), people],
    [capped(facts.pm.covered, pmTotal), pmTotal],
  ];
  const done = parts.reduce((sum, [d]) => sum + d, 0);
  const total = parts.reduce((sum, [, t]) => sum + t, 0);
  return Math.floor((100 * done) / total);
}

/** The progress page's figures: one line per list, and the overall percentage of the rows setup needs. */
export function workOut(facts: ProgressFacts): SetupWorkbookProgress {
  const lists = SETUP_WORKBOOK_STEPS.map((step) => line(step, facts));
  const percent = overall(lists, facts);
  const ready = percent >= 100 && lists.every((l) => l.toFix === 0);
  return { percent, ready, targets: facts.targets, lists };
}

export async function setupWorkbookProgress(
  pool: Pool,
  ctx: AuthContext,
): Promise<SetupWorkbookProgress> {
  return withTenant(pool, ctx.tenantId, async (tx) => {
    const stored = setupTargetsSchema.safeParse(
      await setting(tx, ctx.tenantId, SETUP_TARGETS_SETTING),
    );
    const counts: ProgressFacts['counts'] = {};
    for (const step of SETUP_WORKBOOK_STEPS) counts[step] = await STEP_RUNNERS[step].count(tx);
    return workOut({
      targets: stored.success ? stored.data : null,
      counts,
      pm: await pmPlanCoverage(tx, ctx.tenantId),
      toFix: await setupRowsToFix(tx),
      loaded: await lastSetupLoads(tx),
    });
  });
}
