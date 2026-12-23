import { withTenant } from '@uptimo/db';
import type { PmChecklistItem } from '@uptimo/shared/pm';
import { runPmAdvance } from '../modules/pm/index.js';
import { raisePlannedTicket } from '../modules/tickets/index.js';
import { SEED, dayPlus, demoPmPlans, dice, type Dice } from './demo-data.js';
import type { LiveClient, LiveContext } from './demo-live-client.js';

/**
 * The demo's preventive maintenance: the last six months of visits done and reported (tick list, readings, who did
 * them), and the next 45 days planned in every state of the workflow (proposed, notified, confirmed, locked). Both go
 * through the routes and services the plant uses; only the visit history needs a service call, because a phone
 * cannot raise a job in the past.
 */

const BASE = '/api/v1/pm/occurrences';
const HOUR = 3_600_000;
const HISTORY_DAYS = 183;
/** The demo plant's day shift (08:00 to 18:30); every visit is worked inside it. */
const DAY_SHIFT = '1';
const TECHS = ['ojas', 'zubin', 'ivaan', 'kairav', 'lakshit', 'reyansh', 'shaurya'];
/** Days from tomorrow for each planned date, in the order of the plans' due dates. */
const OFFSETS = [2, 3, 5, 7, 9, 11, 13, 16, 21, 27, 34, 43];

/** The plant day after `day`, skipping Sundays (the plant does not plan a PM on its day off). */
const workday = (day: string): string =>
  new Date(`${day}T00:00:00Z`).getUTCDay() === 0 ? dayPlus(day, 1) : day;

interface Visit {
  code: string;
  on: string;
  title: string;
  /** The plan's points: the form's ticks and readings. */
  checklist: readonly PmChecklistItem[];
}

/** Every visit of the last six months, oldest first, so each plan ends on its real last visit. */
function visitsOf(asOf: string): Visit[] {
  const since = dayPlus(asOf, -HISTORY_DAYS);
  return demoPmPlans(asOf)
    .flatMap((plan) => {
      const found: Visit[] = [];
      for (let on = plan.lastDoneOn; on && on >= since; on = dayPlus(on, -plan.intervalDays))
        found.push({
          code: plan.machineId,
          on,
          title: plan.title,
          checklist: plan.checklist,
        });
      return found;
    })
    .sort((a, b) => a.on.localeCompare(b.on) || a.code.localeCompare(b.code));
}

/** One visit: raised on its day, started by a technician, closed with the tick list and readings. */
export async function pmHistory(ctx: LiveContext): Promise<number> {
  const { pool, tenantId, client, now } = ctx;
  const roll = dice(SEED + 5);
  let done = 0;
  for (const visit of visitsOf(ctx.asOf)) {
    const machineId = ctx.machines.get(visit.code);
    if (!machineId) throw new Error(`demo live: no machine ${visit.code}`);
    const tech = roll.pick(TECHS);
    // 09:30 on the plant clock (India), work from 10:00 for two to four hours.
    const raisedAt = new Date(`${visit.on}T04:00:00Z`);
    const startedAt = new Date(raisedAt.getTime() + 0.5 * HOUR);
    const closedAt = new Date(startedAt.getTime() + roll.whole(4, 8) * 0.5 * HOUR);
    const missed = roll.next() < 0.12;
    const readings = visitReadings(roll, visit.checklist);
    const ticks = visit.checklist.filter((item) => item.kind === 'tick');
    const skipped = roll.pick(ticks).id;
    // A visit that would end in the future (a demo built for a day ahead of the clock) is not made up.
    if (closedAt > now) continue;
    const { id } = await withTenant(pool, tenantId, async (tx) =>
      raisePlannedTicket(tx, {
        tenantId,
        machineId,
        channel: 'pm',
        // The wording the plant's own PM run gives a job, so the log files it under Planned.
        problem: `PM due: ${visit.title}`,
        reportedByPersonId: await client.personId(tech),
        at: raisedAt,
        scheduledOn: visit.on,
      }),
    );
    const url = `/api/v1/tickets/${id}`;
    await client.call(tech, 'POST', `${url}/start`, { at: startedAt.toISOString() });
    await client.call(tech, 'POST', `${url}/close`, {
      kind: 'report',
      at: closedAt.toISOString(),
      report: {
        // The visit's own day and shift, and the plant's PM code: a report left to the defaults is dated the day
        // the demo is built and has no code, so every visit would count as a breakdown today.
        date: visit.on,
        shiftCode: DAY_SHIFT,
        maintCode: 'PM',
        pmReport: {
          total: ticks.length,
          undone: missed ? [skipped] : [],
          readings,
          comments: missed ? 'One point left for the next visit: part not in stores.' : null,
          ...reportNotes(roll, visit.checklist, missed),
        },
      },
    });
    await signVisit(client, url, ctx.asOf, visit.on);
    await datedSignatures(ctx, id, closedAt);
    done += 1;
  }
  return done;
}

/** Sample notes on the report (ADR 0276): one point's note, the first section's comment, and why a point was left. */
function reportNotes(
  roll: Dice,
  checklist: readonly PmChecklistItem[],
  missed: boolean,
): {
  notes?: Record<string, string>;
  sectionComments?: Record<string, string>;
  undoneReason?: string;
} {
  const ticks = checklist.filter((item) => item.kind === 'tick');
  const noted = roll.next() < 0.6 ? roll.pick(ticks) : null;
  const section = checklist.find((item) => item.section)?.section;
  return {
    ...(noted ? { notes: { [noted.id]: roll.pick(POINT_NOTES) } } : {}),
    ...(section && roll.next() < 0.4
      ? { sectionComments: { [section]: roll.pick(SECTION_COMMENTS) } }
      : {}),
    ...(missed
      ? { undoneReason: 'Part not in stores; ordered, to be done at the next visit.' }
      : {}),
  };
}

const POINT_NOTES = [
  'Slight wear seen, adjusted and tightened.',
  'Topped up to the mark.',
  'Cleaned; filter to be changed at the next visit.',
  'Minor leak at the joint, sealed.',
];
const SECTION_COMMENTS = [
  'Way covers worn: replace at the next PM.',
  'All checks normal.',
  'Coolant tank cleaned and refilled.',
];

/**
 * The sign-offs a filed report collects (ADR 0276 rule 5), from each signer's own login: the maintenance supervisor,
 * production taking the machine back, and the maintenance head's review. The last week's reports are left part way,
 * so the demo shows a report waiting for production and one waiting for review.
 */
async function signVisit(client: LiveClient, url: string, asOf: string, on: string): Promise<void> {
  const age = (Date.parse(asOf) - Date.parse(on)) / 86_400_000;
  const sign = (who: string, as: string, remarks?: string) =>
    client.call(who, 'POST', `${url}/pm-signoff`, { as, ...(remarks ? { remarks } : {}) });
  await sign('navya', 'maintenance');
  if (age <= 2) return;
  await sign(age % 2 < 1 ? 'vihaan' : 'aarush', 'production');
  if (age <= 6) return;
  await sign('tarak', 'review', 'Reviewed. Readings within the usual range.');
}

/**
 * The server stamps a signature with the moment it is given, which in a demo is the moment it is built (23 Dec
 * check: every sign-off read 23 Dec 07:47). A visit's signatures are dated as the plant would give them: maintenance
 * half an hour after the close, production the next morning, the review three days on.
 */
async function datedSignatures(ctx: LiveContext, ticketId: string, closedAt: Date): Promise<void> {
  const after = (hours: number) => new Date(closedAt.getTime() + hours * HOUR).toISOString();
  await withTenant(ctx.pool, ctx.tenantId, (tx) =>
    tx.query(
      `UPDATE breakdown_report
          SET pm_report = jsonb_set(pm_report, '{signoffs}', (
            SELECT coalesce(jsonb_object_agg(slot, entry || jsonb_build_object('at',
                     CASE slot WHEN 'maintenance' THEN $3 WHEN 'production' THEN $4 ELSE $5 END)), '{}'::jsonb)
              FROM jsonb_each(pm_report->'signoffs') AS signed(slot, entry)))
        WHERE tenant_id = $1 AND ticket_id = $2 AND pm_report ? 'signoffs'`,
      [ctx.tenantId, ticketId, after(0.5), after(20), after(72)],
    ),
  );
}

/** Every reading of the form, a few thousandths of a millimetre each: sample values, not the plant's limits. */
function visitReadings(roll: Dice, checklist: readonly PmChecklistItem[]): Record<string, number> {
  return Object.fromEntries(
    checklist
      .filter((item) => item.kind === 'reading')
      .map((item) => [item.id, Number((0.003 + roll.next() * 0.015).toFixed(3))]),
  );
}

/** The next 45 days: twelve dates on the machines whose PM falls due first, walked to different states. */
export async function pmPlanned(ctx: LiveContext): Promise<number> {
  const { pool, tenantId, client, asOf, today, now } = ctx;
  const due = demoPmPlans(asOf)
    .map((plan) => ({
      code: plan.machineId,
      next: dayPlus(plan.lastDoneOn ?? asOf, plan.intervalDays),
    }))
    .sort((a, b) => a.next.localeCompare(b.next) || a.code.localeCompare(b.code))
    .slice(0, OFFSETS.length);
  const dates: Array<{ id: string; offset: number }> = [];
  for (const [i, plan] of due.entries()) {
    const machineId = ctx.machines.get(plan.code);
    if (!machineId) throw new Error(`demo live: no machine ${plan.code}`);
    const offset = OFFSETS[i] as number;
    const made = await client.call<{ id: string }>('tarak', 'POST', BASE, {
      machineId,
      plannedOn: workday(dayPlus(today, offset)),
    });
    dates.push({ id: made.id, offset });
  }
  // The daily run tells production about every date inside the notice window (15 days).
  await runPmAdvance(pool, { now, boss: null, tenantId });
  for (const { id } of dates.filter((d) => d.offset <= 9))
    await client.call('saanvi', 'POST', `${BASE}/${id}/confirm`, {});
  for (const [i, { id }] of dates.filter((d) => d.offset <= 5).entries()) {
    await client.call('tarak', 'POST', `${BASE}/${id}/lock`, {});
    await crewFor(client, id, i);
  }
  return dates.length;
}

/** A locked date gets a lead and a helper from the crew. */
async function crewFor(client: LiveClient, id: string, i: number): Promise<void> {
  const lead = TECHS[i % TECHS.length] as string;
  const helper = TECHS[(i + 3) % TECHS.length] as string;
  await client.call('tarak', 'PUT', `${BASE}/${id}/assignments`, {
    assignments: [
      { personId: await client.personId(lead), role: 'primary' },
      { personId: await client.personId(helper), role: 'support' },
    ],
  });
}
