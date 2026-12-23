import type { PoolClient } from 'pg';
import {
  apiError,
  type BreakdownReportBody,
  type PmChecklistItem,
  type PmPlanForJob,
} from '@uptimo/shared';
import { followUpText, hasMandatory } from '@uptimo/domain/pm-checklist';
import { pmChecklistFor, pmPlanById, pmPlanForMachine, type PmPlan } from '../plant/index.js';
import type { CommandAction } from '@uptimo/shared';
import type { LoadedCtx, Outcome, Tx } from './mapper.js';
import { pmJobPlanOf } from './ports.js';
import { invalid, storedReport } from './pm-report.js';
import { leaveTask } from './task-raise.js';
import { clearPmDraft } from './repo/pm-draft.js';
import { numberPmJob } from './repo/pm-number.js';

/**
 * The PM close (ticket 49c, R8). 46b's store writes `input.body.pmReport` verbatim, so the route builds the stored
 * object here **before** the store: it resolves the plan behind the job, derives `total`/`doneBy`, and validates
 * every ticked point and reading against the plan's checklist, so a client cannot lie about how many points a plan
 * has or who did the job. `afterClose` moves the accepted plan in the same transaction, active plans only.
 *
 * ADR 0097: the checklist is the one the plant module resolves for the job (the plan's own, else its machine
 * type's). A mandatory point left out refuses the close, the readings outside their limits are worked out here and
 * never taken from the client, and `followUp` leaves the words of one follow-up task on `tx.pmFollowUp`.
 */

export const PM_CHANNEL = 'pm';

const NO_PLAN = "That plan is not this job's PM plan";

function unknownPlan(): Outcome {
  return { status: 404, body: apiError('not_found', 'Unknown PM plan', 'planId') };
}

/** The plan as the job's detail carries it, no timestamp (R3, 49c), with the checklist the job uses (ADR 0097). */
export function pmPlanForJob(plan: PmPlan, checklist: readonly unknown[]): PmPlanForJob {
  return {
    id: plan.id,
    title: plan.title,
    machineId: plan.machineId,
    category: plan.category,
    intervalDays: plan.intervalDays,
    meterInterval: plan.meterInterval,
    meterTolerance: plan.meterTolerance,
    lastMeterReading: plan.lastMeterReading,
    lastDoneOn: plan.lastDoneOn,
    checklist: checklist as PmChecklistItem[],
    active: plan.active,
    ...(plan.standardMinutes === null ? {} : { standardMinutes: plan.standardMinutes }),
    ...(plan.type ? { typeName: plan.type.name } : {}),
  };
}

/**
 * The plan a PM job runs under: its own PM type's when it was raised for one (ADR 0278), whatever has happened to the
 * type since, else the machine's full PM (R3).
 */
export async function planOfJob(
  client: PoolClient,
  tenantId: string,
  job: { ticketId: string; machineId: string },
): Promise<PmPlan | null> {
  const datedId = await pmJobPlanOf(client, tenantId, job.ticketId);
  const dated = datedId === null ? null : await pmPlanById(client, tenantId, datedId);
  return dated?.type ? dated : pmPlanForMachine(client, tenantId, job.machineId);
}

/** The close's report body, when the command carries one. */
function reportBody(tx: Tx): BreakdownReportBody | null {
  const body = tx.body.report as BreakdownReportBody | undefined;
  return body && typeof body === 'object' ? body : null;
}

/** A PM report belongs to `close` (the phone) and to the late `report`; no other command carries one. */
function carriesPmReport(action: CommandAction): boolean {
  return action === 'close' || action === 'report';
}

/**
 * The plan a close is allowed to record (R8). The effective plan is the answer; a plan switched off after the job
 * opened is accepted when it targets the job's own machine and is not moved; anything else is refused, so a
 * `planId` from another plant (404) or another machine's plan (422) cannot close this job.
 */
async function acceptedPlan(
  client: PoolClient,
  tx: Tx,
  loaded: LoadedCtx,
  requestedId: string | undefined,
): Promise<{ plan: PmPlan | null } | Outcome> {
  const machineId = loaded.ticket.machineId;
  const effective = machineId
    ? await planOfJob(client, tx.tenantId, { ticketId: loaded.ticket.id, machineId })
    : null;
  if (requestedId === undefined) return { plan: effective };
  const requested = await pmPlanById(client, tx.tenantId, requestedId);
  // A plan row that is gone (or another plant's) closes to an empty checklist only when the machine has no
  // effective plan; otherwise the id names nothing this job may record (R8: never a dead end, never a lie).
  if (!requested) return effective ? unknownPlan() : { plan: null };
  if (requested.id === effective?.id) return { plan: requested };
  const switchedOff = !requested.active && machineId !== null && requested.machineId === machineId;
  return switchedOff ? { plan: requested } : invalid(NO_PLAN, 'planId');
}

/** A report that is not a PM job's keeps `pm_report` NULL, so a smuggled one never lands (R8). */
function dropForeignReport(report: BreakdownReportBody | null): null {
  if (report?.pmReport) delete report.pmReport;
  return null;
}

/** Whether this command stores the report it carries: a late report always, a close only as `kind: 'report'`. */
function storesReport(tx: Tx): boolean {
  return tx.action === 'report' || tx.body.kind === 'report';
}

const MUST_REPORT = 'This PM has points that must be done: close it with its PM report';
const NOTHING_OUT = 'No reading is out of limit, so there is no follow-up task to raise';
const NEEDS_REPORT = 'A follow-up task is raised only with the PM report';

/** The job's plan and the checklist it uses, as the stored object is built from them. */
interface JobChecklist {
  plan: PmPlan | null;
  items: readonly PmChecklistItem[];
}

/** The machine's code as the job's own snapshot holds it. */
function machineCodeOf(loaded: LoadedCtx): string | null {
  return (loaded.extras.machineSnapshot as { code?: string } | null)?.code ?? null;
}

/**
 * Builds the stored object on the body (the store writes it verbatim); a refusal has written nothing. A close that
 * stores no PM report (mark done) is refused while the checklist has a mandatory point: otherwise the rule would
 * have a way round it. `followUp` is the request's: its words go on `tx.pmFollowUp` and it is never stored.
 */
function storePmReport(
  tx: Tx,
  loaded: LoadedCtx,
  report: BreakdownReportBody | null,
  job: JobChecklist,
): Outcome | null {
  const input = report?.pmReport;
  const stored = input !== undefined && storesReport(tx);
  if (!stored && hasMandatory(job.items)) return invalid(MUST_REPORT, 'report.pmReport');
  // An API close may carry no PM data at all (a mark-done close): the plan still moves, `pm_report` stays NULL.
  if (!report || !input) return null;
  const built = storedReport(job.plan, input, job.items, tx.actingPersonId);
  if ('status' in built) return built;
  if (input.followUp === true) {
    if (!stored) return invalid(NEEDS_REPORT, 'followUp');
    if (built.outside.length === 0) return invalid(NOTHING_OUT, 'followUp');
    tx.pmFollowUp = followUpText(
      { ref: loaded.ticket.ref, machineCode: machineCodeOf(loaded) },
      built.outside,
      built.report.readings,
    );
  }
  report.pmReport = built.report;
  return null;
}

/**
 * Called by `executeCommand` before the transition writes anything. For a PM job it sets the stored object on
 * `tx.body.report.pmReport` (the store then writes it verbatim) and leaves the accepted plan on `tx.pmPlanId` for
 * `afterClose`.
 */
export async function preparePmClose(
  client: PoolClient,
  tx: Tx,
  loaded: LoadedCtx,
): Promise<Outcome | null> {
  const report = reportBody(tx);
  if (loaded.extras.raisedChannel !== PM_CHANNEL) return dropForeignReport(report);
  if (!carriesPmReport(tx.action)) return null;
  const accepted = await acceptedPlan(client, tx, loaded, report?.pmReport?.planId);
  if ('status' in accepted) return accepted;
  const plan = accepted.plan;
  if (tx.action === 'close') tx.pmPlanId = plan?.id ?? null;
  const items = (await pmChecklistFor(
    client,
    tx.tenantId,
    loaded.ticket.machineId,
    plan,
  )) as PmChecklistItem[];
  return storePmReport(tx, loaded, report, { plan, items });
}

/**
 * Raises the follow-up task a PM report asked for (ADR 0097), in the command's own transaction and before the
 * report is stored, so the stored report names the task. It is a follow-up task like any other: a child of the PM
 * job, listed on its Tasks tab and written on its history.
 */
export async function leavePmFollowUp(
  client: PoolClient,
  tx: Tx,
  loaded: LoadedCtx,
  ticket: { lastEventSeq: number; closedAt: Date | null },
): Promise<{ task?: { id: string; ref: string } }> {
  const stored = reportBody(tx)?.pmReport;
  if (!tx.pmFollowUp || !stored) return {};
  const task = await leaveTask(client, tx, loaded, {
    task: { text: tx.pmFollowUp, reasonCode: null },
    ticket,
  });
  stored.followUpTicketId = task.id;
  stored.followUpRef = task.ref;
  return { task };
}

/** A PM job's close files its report, so the job takes its `PM-` number here (ADR 0276); any other keeps its ref. */
export async function numberFiledPm(
  client: PoolClient,
  tx: Tx,
  loaded: LoadedCtx,
  ref: string,
): Promise<string> {
  if (tx.action !== 'close' || loaded.extras.raisedChannel !== PM_CHANNEL) return ref;
  // The finished report is stored now: the draft it was filled from has done its job (ADR 0276 rule 4).
  await clearPmDraft(client, tx.tenantId, tx.ticketId);
  return numberPmJob(client, tx.tenantId, tx.ticketId, ref);
}
