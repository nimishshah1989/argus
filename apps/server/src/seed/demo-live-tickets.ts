import { FAULTS, demoBreakdowns, type Fault } from './demo-breakdowns.js';
import { dayPlus } from './demo-data.js';
import type { LiveContext } from './demo-live-client.js';

/**
 * The demo's open tickets: breakdowns in the states a floor is in on any morning, on the machines that break down
 * most. Each is raised through the app's own routes (so its SLA clocks, severity, events and figures are real) and
 * then aged by an administrator's correction, because the phone cannot raise a stop in the past.
 */

const MINUTE = 60_000;

/** Machine codes by how many breakdowns the history gave them, most first. */
export function worstMachines(asOf: string): string[] {
  const counts = new Map<string, number>();
  for (const row of demoBreakdowns(asOf))
    counts.set(row.machineId, (counts.get(row.machineId) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([code]) => code);
}

const fault = (problem: string): Fault => {
  const found = FAULTS.find((f) => f.problem === problem);
  if (!found) throw new Error(`demo live: no such fault: ${problem}`);
  return found;
};

/** Where one open ticket stands. Every field after `rank` is optional: a ticket does only what it names. */
interface Scenario {
  /** Place in `worstMachines`: 0 is the machine with the most breakdowns. */
  rank: number;
  problem: string;
  reporter: string;
  /** Minutes since the stop was reported. */
  ageMin: number;
  /** The technician who answers; a ticket without one is nobody's yet. */
  tech?: string;
  /** Minutes after the report that work began. */
  startedAfterMin?: number;
  /** A note the technician types on the job. */
  note?: string;
  /** The spare the technician wrote down, typed on the note. */
  spare?: string;
  /** The reason the job is stopped, from the plant's wait list, and the day it should be back. */
  wait?: { reason: string; backInDays: number; note: string };
  /** A colleague the job is handed to, with the handover note. */
  handTo?: string;
  handNote?: string;
  /** A spare line off the store's list, to be issued on the job. */
  issue?: { name: string; qty: number };
}

/** Seven open breakdowns: raised, acknowledged, in progress, in progress on a critical machine, waiting, vendor, overdue. */
export const SCENARIOS: readonly Scenario[] = [
  {
    rank: 0,
    problem: fault('Spindle drive overload alarm').problem,
    reporter: 'aarush',
    ageMin: 75,
    tech: 'ojas',
    startedAfterMin: 12,
    note: 'Load is normal, drive fan is choked with oil mist. Cleaning it now.',
  },
  {
    rank: 1,
    problem: fault('Spindle noise at high speed').problem,
    reporter: 'darsh',
    ageMin: 6 * 60 + 20,
    tech: 'zubin',
    startedAfterMin: 25,
    spare: 'Spindle bearing set',
    wait: {
      reason: 'waiting for spare',
      backInDays: 2,
      note: 'Bearing set is below minimum in stores. Purchase has the order, supplier says two days.',
    },
  },
  {
    rank: 2,
    problem: fault('Hydraulic oil leak at chuck cylinder').problem,
    reporter: 'hridaan',
    ageMin: 27 * 60,
    tech: 'reyansh',
    startedAfterMin: 40,
    wait: {
      reason: 'sent to vendor for repair',
      backInDays: 3,
      note: 'Cylinder sent to the vendor for re-honing. Seal kit will be fitted when it is back.',
    },
  },
  {
    rank: 3,
    problem: fault('Machine not starting, control power trips').problem,
    reporter: 'eshan',
    ageMin: 8,
  },
  {
    rank: 4,
    problem: fault('Tool changer stuck between pockets').problem,
    reporter: 'kiaan',
    ageMin: 40,
    tech: 'kairav',
    startedAfterMin: 6,
    handTo: 'ivaan',
    handNote: 'Arm is free, pocket 7 still to align. Ivaan to carry on.',
  },
  {
    rank: 5,
    problem: fault('Coolant pump not delivering').problem,
    reporter: 'nirvaan',
    ageMin: 2 * 60,
    tech: 'shaurya',
    startedAfterMin: 20,
    note: 'Tank cleaned, pump seized. Fitting the new pump from stores.',
    issue: { name: 'Coolant pump', qty: 1 },
  },
  {
    rank: 6,
    problem: fault('Z axis backlash, size variation').problem,
    reporter: 'aarush',
    ageMin: 11 * 60,
  },
];

interface Raised {
  id: string;
  ref: string;
}

/** The technician's side of one job: start, a note, a spare off the list, a handover, then a wait. */
async function workOn(ctx: LiveContext, s: Scenario, id: string, reportedAt: Date): Promise<void> {
  const { client, now } = ctx;
  const { tech } = s;
  if (!tech) return;
  const url = `/api/v1/tickets/${id}`;
  if (s.startedAfterMin !== undefined) {
    const at = new Date(reportedAt.getTime() + s.startedAfterMin * MINUTE);
    await client.call(tech, 'POST', `${url}/start`, { at: at.toISOString() });
  }
  if (s.note || s.spare)
    await client.call(tech, 'POST', `${url}/update`, {
      text: s.note ?? `Needs ${s.spare}`,
      ...(s.spare ? { spare: s.spare } : {}),
    });
  if (s.handTo)
    await client.call(tech, 'POST', `${url}/transfer`, {
      toPersonId: await client.personId(s.handTo),
      note: s.handNote ?? 'Handing over to you.',
    });
  if (s.wait)
    await client.call(tech, 'POST', `${url}/pause`, {
      reasonCode: s.wait.reason,
      note: s.wait.note,
      expectedBackOn: dayPlus(now.toISOString().slice(0, 10), s.wait.backInDays),
    });
}

/** Raises one scenario as its reporter, then ages the stop: the phone cannot raise a stop in the past. */
async function raiseAged(ctx: LiveContext, s: Scenario, machineId: string): Promise<Raised> {
  const { ticket } = await ctx.client.call<{ ticket: Raised }>(
    s.reporter,
    'POST',
    '/api/v1/tickets',
    {
      kind: 'stopped',
      machineId,
      problem: s.problem,
    },
  );
  await ctx.client.call('admin', 'POST', `/api/v1/tickets/${ticket.id}/correct`, {
    reason: 'Demo: the stop was reported earlier',
    changes: { reportedAt: new Date(ctx.now.getTime() - s.ageMin * MINUTE).toISOString() },
  });
  return ticket;
}

/** Raises and walks every scenario; returns the tickets raised, in scenario order. */
export async function openTickets(
  ctx: LiveContext,
  worst: readonly string[],
  spares: ReadonlyMap<string, string>,
): Promise<Raised[]> {
  const out: Raised[] = [];
  for (const s of SCENARIOS) {
    const machineId = ctx.machines.get(worst[s.rank] ?? '');
    if (!machineId) throw new Error(`demo live: no machine ranked ${s.rank}`);
    const ticket = await raiseAged(ctx, s, machineId);
    await workOn(ctx, s, ticket.id, new Date(ctx.now.getTime() - s.ageMin * MINUTE));
    const spareId = s.issue ? spares.get(s.issue.name) : undefined;
    if (s.tech && s.issue) {
      if (!spareId) throw new Error(`demo live: ${s.issue.name} is not in the spares list`);
      await ctx.client.call(s.tech, 'POST', `/api/v1/tickets/${ticket.id}/spares`, {
        spareId,
        qty: s.issue.qty,
      });
    }
    out.push(ticket);
  }
  return out;
}
