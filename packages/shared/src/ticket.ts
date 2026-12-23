import { z } from 'zod';
import { pmChecklistItemSchema } from './pm-checklist-item.js';
import { pmSignoffsSchema } from './pm-signoff.js';
import { BREAKDOWN_CHANNELS, PLANNED_CHANNELS } from './channel.js';
import { calendarDay } from './plant-settings.js';
import { taskDownMinSchema, taskInputSchema } from './tasks.js';

// ISO timestamps are coerced to Date so the parsed body matches the domain Command types.
/** An instant the plant recorded: from 1900 on, like a plant date ("all years" runs from the first year recorded). */
const fromPlantYears = (at: Date): boolean => at.getUTCFullYear() >= 1900;
const iso = z.coerce.date().refine(fromPlantYears, 'Use a year from 1900');

/** The shared cap on every reason a ticket command carries; the phone field must not type past it. */
export const REASON_MAX_LENGTH = 500;

export const raiseTicketSchema = z
  .object({
    kind: z.enum(['stopped', 'support', 'general']).default('stopped'),
    machineId: z.guid().optional(),
    location: z.string().max(200).optional(),
    workType: z.string().max(60).optional(),
    urgent: z.boolean().optional(),
    problem: z.string().min(1).max(2000),
    problemLang: z.string().max(2000).optional(),
    /** Where the person raised it from; planned (`pm`/`inspection`) and history channels have their own paths. */
    channel: z.enum(BREAKDOWN_CHANNELS).optional(),
    reportedByPersonId: z.guid().optional(),
    reportedByRole: z.string().max(60).optional(),
    startNow: z.boolean().optional(),
    startByPersonId: z.guid().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.kind === 'general') {
      if (!value.location) {
        ctx.addIssue({ code: 'custom', path: ['location'], message: 'Location is required' });
      }
      if (!value.workType) {
        ctx.addIssue({ code: 'custom', path: ['workType'], message: 'Work type is required' });
      }
    } else if (!value.machineId) {
      ctx.addIssue({ code: 'custom', path: ['machineId'], message: 'Machine is required' });
    }
  });
export type RaiseTicketBody = z.infer<typeof raiseTicketSchema>;

export const COMMAND_ACTIONS = [
  'start',
  'join',
  'leave',
  'pause',
  'resume',
  'transfer',
  'update',
  'machine-running',
  'machine-stopped',
  'close',
  'report',
  'cancel',
  'restore',
  'correct',
  'upgrade-kind',
  'acknowledge',
  'acknowledge-escalation',
  'handback',
  'lockout-confirm',
  'assign',
] as const;
export type CommandAction = (typeof COMMAND_ACTIONS)[number];

/**
 * Who acts is the session's person, so a command may leave this out. Repeating that person is accepted (older
 * clients do); naming anyone else is refused with 403 `forbidden`, on a shared phone too.
 */
const actingPerson = z.guid().optional();

export const startTicketSchema = z.object({
  personId: actingPerson,
  at: iso.optional(),
  /** Starting a follow-up task: is the machine stopped while it is worked? (Bhaven's note D10) */
  machineStopped: z.boolean().optional(),
});
export type StartTicketBody = z.infer<typeof startTicketSchema>;

/** ADR 0162: a supervisor or above names who should take the ticket; nobody's work starts. */
export const assignTicketSchema = z.object({
  personId: actingPerson,
  toPersonId: z.guid(),
});
export type AssignTicketBody = z.infer<typeof assignTicketSchema>;

export const acknowledgeTicketSchema = z.object({ personId: actingPerson });
export type AcknowledgeTicketBody = z.infer<typeof acknowledgeTicketSchema>;

/** Who acknowledges an escalation is the signed-in person; the body may leave it out or repeat it (checked against the session). */
export const acknowledgeEscalationSchema = z.object({ personId: actingPerson });

export const joinTicketSchema = z.object({
  personId: actingPerson,
  role: z.enum(['primary', 'support']),
});
export type JoinTicketBody = z.infer<typeof joinTicketSchema>;

export const leaveTicketSchema = z.object({
  personId: actingPerson,
  reason: z.string().min(1).max(REASON_MAX_LENGTH),
});
export type LeaveTicketBody = z.infer<typeof leaveTicketSchema>;

export const pauseTicketSchema = z.object({
  personId: actingPerson,
  reasonCode: z.string().min(1).max(60),
  note: z.string().max(2000).optional(),
  expectedBackOn: z.string().optional(),
  assignToPersonId: z.guid().optional(),
});
export type PauseTicketBody = z.infer<typeof pauseTicketSchema>;

export const resumeTicketSchema = z.object({
  personId: actingPerson,
  note: z.string().max(2000).optional(),
});
export type ResumeTicketBody = z.infer<typeof resumeTicketSchema>;

export const transferTicketSchema = z.object({
  personId: actingPerson,
  toPersonId: z.guid().optional(),
  toShift: z.string().max(60).optional(),
  note: z.string().min(1).max(2000),
});
export type TransferTicketBody = z.infer<typeof transferTicketSchema>;

export const updateTicketSchema = z.object({
  personId: actingPerson,
  text: z.string().min(1).max(2000),
  spare: z.string().max(200).optional(),
  /** The day the machine is expected back; blank is none. */
  expectedOn: z.union([z.literal(''), calendarDay]).optional(),
});
export type UpdateTicketBody = z.infer<typeof updateTicketSchema>;

export const machineRunningSchema = z.object({
  personId: actingPerson,
  at: iso.optional(),
});
export type MachineRunningBody = z.infer<typeof machineRunningSchema>;

export const machineStoppedSchema = z.object({
  personId: actingPerson,
  at: iso.optional(),
});
export type MachineStoppedBody = z.infer<typeof machineStoppedSchema>;

/** A note against one point of the checklist, by its item id (ADR 0276). */
export const pmNotesSchema = z
  .record(z.string().min(1).max(200), z.string().max(500))
  .refine((notes) => Object.keys(notes).length <= 300, 'Too many notes');
/** A comment for one section of the plant's form, by the section's name (ADR 0276). */
export const pmSectionCommentsSchema = z
  .record(z.string().min(1).max(60), z.string().max(1000))
  .refine((comments) => Object.keys(comments).length <= 20, 'Too many section comments');

/**
 * The data of a PM job's report (D17: the ticked checklist and readings are the ticket's report data, not a
 * table). `total` is what the plan asked for, `undone` the points the technician could not tick, `readings`
 * the meter values taken on the job. `planId` is the plan the close moved; it is optional so a client built
 * before 49c (and 46b's close test) still parses, and the server derives `total`/`doneBy` before storing.
 */
export const pmReportSchema = z
  .object({
    total: z.number().int().min(0),
    undone: z.array(z.string().min(1).max(200)).max(500).default([]),
    readings: z.record(z.string().min(1).max(120), z.number()).default({}),
    comments: z.string().max(4000).nullable().default(null),
    doneBy: z.guid().nullable().default(null),
    planId: z.guid().optional(),
    /**
     * ADR 0097. `followUp` is the request's: raise one follow-up task for the readings out of limit; it is never
     * stored. The other three are the server's, whatever a client sends: the reading items outside their limits
     * (absent when none is), and the task the close raised.
     */
    followUp: z.boolean().optional(),
    outOfLimit: z.array(z.string().min(1).max(200)).max(500).optional(),
    followUpTicketId: z.guid().optional(),
    followUpRef: z.string().min(1).max(40).optional(),
    /** ADR 0276: a note per point (by checklist item id) and a comment per section of the form; absent when none. */
    notes: pmNotesSchema.optional(),
    sectionComments: pmSectionCommentsSchema.optional(),
    /** Why the points on `undone` were not done; kept only when some point is (ADR 0276). */
    undoneReason: z.string().max(1000).optional(),
    /** ADR 0276 rule 5: the server's, written by `POST /tickets/:id/pm-signoff` after the report is filed. */
    signoffs: pmSignoffsSchema.optional(),
    /** The server's: the title and points as they were asked, so a later change to the list rewrites no old report. */
    asked: z
      .object({ title: z.string(), items: z.array(pmChecklistItemSchema) })
      .strict()
      .optional(),
  })
  .strict();
export type PmReport = z.infer<typeof pmReportSchema>;

export const breakdownReportSchema = z.object({
  problem: z.string().min(1).max(2000).optional(),
  observedBy: z.string().max(200).optional(),
  correctiveAction: z.string().max(4000).optional(),
  /**
   * The words as spoken in Gujarati or Hindi, when a box was filled by voice (ADR 0105 item 10). The English stays
   * in `problem` and `correctiveAction`; left out when the box was typed.
   */
  problemLang: z.string().max(2000).optional(),
  correctiveActionLang: z.string().max(4000).optional(),
  doneByPersonIds: z.array(z.guid()).optional(),
  supportedByPersonIds: z.array(z.guid()).optional(),
  downtimeMin: z.number().int().min(0).optional(),
  responseMin: z.number().int().min(0).optional(),
  repairMin: z.number().int().min(0).optional(),
  breakdownCategory: z.enum(['E', 'M', 'E/M', 'PM']).optional(),
  maintCode: z.string().max(60).optional(),
  spareUsed: z.string().max(200).optional(),
  rootCause: z.string().max(2000).optional(),
  /** A `failure_code` list item of the plant; the database trigger is the one that knows the list (ticket 47). */
  failureComponent: z.string().min(1).max(120).optional(),
  failureMode: z.string().min(1).max(120).optional(),
  failureCause: z.string().min(1).max(120).optional(),
  failureAction: z.string().min(1).max(120).optional(),
  /**
   * Part and fault codes a person picked or confirmed at close-out (ADR 0330). Left out, the server stores only the
   * codes it is sure of from the words, marked as read by the app. Sent, they are stored as the person's.
   */
  codes: z
    .object({
      system: z.string().min(1).max(20).optional(),
      part: z.string().min(1).max(20).optional(),
      fault: z.string().min(1).max(20).optional(),
      cause: z.string().min(1).max(20).optional(),
      action: z.string().min(1).max(20).optional(),
    })
    .strict()
    .optional(),
  /** Set on the report a PM job produces; left out by every older caller. */
  pmReport: pmReportSchema.optional(),
  /** The person the report is handed over to. Typed text (`handoverName`) is for imported history; use this. */
  handoverPersonId: z.guid().optional(),
  handoverName: z.string().max(120).optional(),
  date: calendarDay.optional(),
  shiftCode: z.string().max(60).optional(),
});
export type BreakdownReportBody = z.infer<typeof breakdownReportSchema>;

const isoInstant = z
  .string()
  .datetime({ offset: true })
  .transform((value) => new Date(value))
  .refine(fromPlantYears, 'Use a year from 1900');

/** A breakdown that already happened: recorded after the fact as a closed ticket with its report. */
export const pastBreakdownSchema = z
  .object({
    machineId: z.guid(),
    reportedAt: isoInstant,
    workStartedAt: isoInstant.optional(),
    runningAt: isoInstant,
    problem: z.string().min(1).max(2000),
    reportedByPersonId: z.guid().optional(),
    closedByPersonId: z.guid().optional(),
    report: breakdownReportSchema.optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const { reportedAt, workStartedAt, runningAt } = value;
    if (workStartedAt && workStartedAt < reportedAt) {
      ctx.addIssue({
        code: 'custom',
        path: ['workStartedAt'],
        message: 'Work cannot start before the stop was reported',
      });
    }
    if (runningAt < (workStartedAt ?? reportedAt)) {
      ctx.addIssue({
        code: 'custom',
        path: ['runningAt'],
        message: 'The machine cannot run again before work began',
      });
    }
  });
export type PastBreakdownBody = z.infer<typeof pastBreakdownSchema>;

export const closeTicketSchema = z.object({
  personId: actingPerson,
  kind: z.enum(['report', 'no_report', 'done']),
  at: iso.optional(),
  note: z.string().max(2000).optional(),
  report: breakdownReportSchema.optional(),
  /** A job left unfinished: becomes a child task of this ticket (not allowed on a plain work request). */
  task: taskInputSchema.optional(),
  /** Closing a follow-up task only: the minutes the machine stood still for it. */
  taskDownMin: taskDownMinSchema.optional(),
});
export type CloseTicketBody = z.infer<typeof closeTicketSchema>;

export const reportTicketSchema = z.object({
  personId: actingPerson,
  report: breakdownReportSchema,
});
export type ReportTicketBody = z.infer<typeof reportTicketSchema>;

export const cancelTicketSchema = z.object({
  personId: actingPerson,
  reason: z.string().min(1).max(REASON_MAX_LENGTH),
});
export type CancelTicketBody = z.infer<typeof cancelTicketSchema>;

/** Production's answer to a sign-off; a dispute needs its reason. */
export const handbackTicketSchema = z
  .object({
    personId: actingPerson,
    response: z.enum(['confirmed', 'disputed']),
    reason: z.string().trim().min(1).max(REASON_MAX_LENGTH).optional(),
  })
  .refine((body) => body.response === 'confirmed' || body.reason !== undefined, {
    message: 'A reason is required',
    path: ['reason'],
  });
export type HandbackTicketBody = z.infer<typeof handbackTicketSchema>;

export const restoreTicketSchema = z.object({
  personId: actingPerson,
  reason: z.string().min(1).max(REASON_MAX_LENGTH),
});
export type RestoreTicketBody = z.infer<typeof restoreTicketSchema>;

export const correctTicketSchema = z.object({
  reason: z.string().min(1).max(REASON_MAX_LENGTH),
  changes: z.object({
    reportedAt: iso.optional(),
    startedAt: iso.optional(),
    closedAt: iso.optional(),
    problem: z.string().min(1).max(2000).optional(),
    machineId: z.guid().nullable().optional(),
    kind: z.enum(['stopped', 'support', 'general']).optional(),
    leadPersonId: z.guid().nullable().optional(),
    closedByPersonId: z.guid().nullable().optional(),
    // set directly, as the admin's correction of his app did; kept as overrides and marked in the figures
    // null takes the minutes set by hand off again
    activeMin: z.number().int().min(0).max(100000).nullable().optional(),
    waitMin: z.number().int().min(0).max(100000).nullable().optional(),
  }),
});
export type CorrectTicketBody = z.infer<typeof correctTicketSchema>;

// The domain exposes upgradeKind; the acting person is the session's person, not the body.
export const upgradeKindSchema = z.object({ personId: actingPerson });
export type UpgradeKindBody = z.infer<typeof upgradeKindSchema>;

const TICKET_STATUSES: readonly string[] = ['open', 'working', 'waiting', 'closed', 'cancelled'];
const TICKET_KINDS: readonly string[] = ['stopped', 'support', 'general'];
/** Every channel a ticket can be raised through, one home (`channel.ts`) plus the two history channels. */
const TICKET_CHANNELS: readonly string[] = [
  ...BREAKDOWN_CHANNELS,
  ...PLANNED_CHANNELS,
  'import',
  'backfill',
];

function csvOk(raw: string | undefined, allowed: readonly string[]): boolean {
  if (raw === undefined) return true;
  const parts = raw.split(',').filter(Boolean);
  return parts.length > 0 && parts.every((part) => allowed.includes(part));
}

/**
 * A list bound: a plant day (`2026-11-03`) or an instant with its offset (`2026-11-03T00:00:00Z`), whose day must be
 * one the database can hold (a real day with a four-digit year), so a bad bound is a 422 and never a database error.
 */
const dayOrInstant = z
  .union([calendarDay, z.string().datetime({ offset: true })])
  .refine((v) => calendarDay.safeParse(v.slice(0, 10)).success, 'Use a real date');

export const listTicketsQuerySchema = z
  .object({
    status: z.string().optional(),
    kind: z.string().optional(),
    /** The channel the ticket was raised through (`pm` is the technician's PM job list, 49c). */
    channel: z.string().optional(),
    machineId: z.guid().optional(),
    personId: z.guid().optional(),
    raisedBy: z.guid().optional(),
    from: dayOrInstant.optional(),
    to: dayOrInstant.optional(),
    /**
     * Tickets still going, and those closed or cancelled at or after this instant: the desk's 30-day lists read
     * their window, not the whole closed history.
     */
    since: z.string().datetime({ offset: true }).optional(),
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  })
  .superRefine((value, ctx) => {
    if (!csvOk(value.status, TICKET_STATUSES)) {
      ctx.addIssue({ code: 'custom', message: 'Unknown status', path: ['status'] });
    }
    if (!csvOk(value.kind, TICKET_KINDS)) {
      ctx.addIssue({ code: 'custom', message: 'Unknown kind', path: ['kind'] });
    }
    if (!csvOk(value.channel, TICKET_CHANNELS)) {
      ctx.addIssue({ code: 'custom', message: 'Unknown channel', path: ['channel'] });
    }
  });
export type ListTicketsQuery = z.infer<typeof listTicketsQuerySchema>;
