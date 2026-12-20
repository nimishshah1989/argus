import { z } from 'zod';
import { LOGIN_ROLES } from './people.js';

/**
 * The words and the stored shapes of migration 0017 (ADR 0082) and of the migrations that add to it (0025, spares,
 * ADR 0090): spares, the PM workflow, the manpower planner,
 * conversation and dashboards. Every list here is the CHECK of its column, word for word
 * (`tools/work-model-contract.test.ts` reads the migration and fails when they differ), and every object schema is
 * what one JSON column holds. The request and reply contracts of each module live in that module's own file; this
 * file changes only together with a migration.
 */

const id = z.string().uuid();

// Spares -------------------------------------------------------------------------------------------------------------

/** One other spelling of a spare, as stored in `spare.aliases`: lower case, trimmed, never empty. */
export const spareAliasSchema = z
  .string()
  .transform((v) => v.trim().toLowerCase())
  .pipe(z.string().min(1).max(120));

/** `spare_issue.override_reason` (migration 0025, ADR 0090): why a line was allowed to take the stock below zero. */
export const SPARE_OVERRIDE_REASONS = [
  'stock_file_old',
  'received_not_posted',
  'count_wrong',
  'borrowed',
] as const;
export type SpareOverrideReason = (typeof SPARE_OVERRIDE_REASONS)[number];

// PM workflow --------------------------------------------------------------------------------------------------------

/** `pm_occurrence.state`, in the order a planned PM walks through it; `cancelled` can follow any open state. */
export const PM_OCCURRENCE_STATES = [
  'proposed',
  'notified',
  'confirmed',
  'locked',
  'done',
  'missed',
  'cancelled',
] as const;
export type PmOccurrenceState = (typeof PM_OCCURRENCE_STATES)[number];

/** The states in which the date still lies ahead and can be moved. */
export const PM_OCCURRENCE_OPEN_STATES = [
  'proposed',
  'notified',
  'confirmed',
  'locked',
] as const satisfies readonly PmOccurrenceState[];

/** `pm_occurrence.source`: the yearly plan, the tool's suggestion, a rule, a person, or a cell move counted as a PM. */
export const PM_OCCURRENCE_SOURCES = ['plan', 'suggested', 'rule', 'manual', 'move'] as const;
export type PmOccurrenceSource = (typeof PM_OCCURRENCE_SOURCES)[number];

/** `pm_assignment.role`, the same two words as `crew_member.role`. */
export const PM_ASSIGNMENT_ROLES = ['primary', 'support'] as const;
export type PmAssignmentRole = (typeof PM_ASSIGNMENT_ROLES)[number];

// Manpower planner ---------------------------------------------------------------------------------------------------

/** `person.employment_type`. */
export const EMPLOYMENT_TYPES = ['permanent', 'contract', 'apprentice'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

/** `position.kind`: a machine somebody runs, or a support post with no machine. */
export const POSITION_KINDS = ['machine', 'support'] as const;
export type PositionKind = (typeof POSITION_KINDS)[number];

/** `position.category` (migration 0035): coverage counts `operator` posts; `staff` posts lead a cell. */
export const POSITION_CATEGORIES = ['staff', 'setter', 'operator', 'finishing', 'support'] as const;
export type PositionCategory = (typeof POSITION_CATEGORIES)[number];

/** `position.team` (migration 0035): maintenance crews are planned on the same board as production. */
export const ROSTER_TEAMS = ['production', 'maintenance'] as const;
export type RosterTeam = (typeof ROSTER_TEAMS)[number];

/** A roster shift code, as `placement.shift_code` and `person.fixed_shift` accept it. */
export const ROSTER_SHIFT_CODE = /^[A-Za-z0-9_-]{1,8}$/;
export const rosterShiftCodeSchema = z.string().regex(ROSTER_SHIFT_CODE);

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** The `setting` key that holds the production shifts of the planner. */
export const ROSTER_SHIFTS_SETTING = 'roster_shifts';

/**
 * The production shifts, as the `roster_shifts` setting holds them. They may overlap (Cosmos hands over for 30
 * minutes), which is why they are not `shift` rows: a breakdown is filed under the one `shift` its time falls in.
 */
export const rosterShiftsSchema = z
  .array(
    z
      .object({
        code: rosterShiftCodeSchema,
        name: z.string().trim().min(1).max(40),
        startsAt: clock,
        endsAt: clock,
        /**
         * False for a shift nobody rotates into or out of, such as the General shift (Bhaven's review row 67): its
         * people stay in it until someone moves them by hand. Missing is true, as every shift saved before it.
         */
        rotates: z.boolean().optional(),
      })
      .strict(),
  )
  .min(1)
  .max(6)
  .refine((shifts) => new Set(shifts.map((s) => s.code)).size === shifts.length, {
    message: 'Each shift needs its own code',
  });
export type RosterShifts = z.infer<typeof rosterShiftsSchema>;

/** `position.required`: the head count per roster shift code; a missing code or 0 is "not required in that shift". */
export const positionRequiredSchema = z.record(
  rosterShiftCodeSchema,
  z.number().int().min(0).max(20),
);
export type PositionRequired = z.infer<typeof positionRequiredSchema>;

const shiftHours = z.number().int().min(1).max(16);

/** One line of `plan_snapshot.placements`: ids only, never a name. */
export const snapshotPlacementSchema = z
  .object({
    positionId: id,
    shiftCode: rosterShiftCodeSchema,
    personId: id,
    hours: shiftHours.nullable(),
  })
  .strict();
export const snapshotPlacementsSchema = z.array(snapshotPlacementSchema).max(5000);
export type SnapshotPlacement = z.infer<typeof snapshotPlacementSchema>;

/** The `setting` key that holds the planner's rules. */
export const ROSTER_RULES_SETTING = 'roster_rules';

const overtimeLimit = z.number().int().min(0).max(84).nullable();

/** A short list of names, each once (compared without case): a role named twice would lead a cell twice. */
const namesOnce = (max: number) =>
  z
    .array(z.string().trim().min(1).max(60))
    .max(max)
    .refine((names) => new Set(names.map((n) => n.toLowerCase())).size === names.length, {
      message: 'Each name may be listed once',
    });

/**
 * The planner's rules, as the `roster_rules` setting holds them (ADR 0100): the days worked in a week, the most
 * planned overtime hours a person of each team may have in a week (null is "no limit agreed"), and the roster roles
 * that lead a cell instead of standing at a position, highest first, and the codes of the machine segments whose
 * machines each need a position (Cosmos: its CNC machines).
 */
export const rosterRulesSchema = z
  .object({
    daysPerWeek: z.number().int().min(1).max(7),
    weeklyOvertimeLimit: z
      .object({ production: overtimeLimit, maintenance: overtimeLimit })
      .strict(),
    staffRoles: namesOnce(20),
    staffedSegments: namesOnce(40).default([]),
  })
  .strict();
export type RosterRules = z.infer<typeof rosterRulesSchema>;

/** What a plant starts with: six days, no limit agreed, no staff roles named. */
export const ROSTER_RULES_DEFAULT: RosterRules = {
  daysPerWeek: 6,
  weeklyOvertimeLimit: { production: null, maintenance: null },
  staffRoles: [],
  staffedSegments: [],
};

const hoursTotal = z.number().min(0).max(1_000_000);

/** `plan_snapshot.summary`: the planner's own totals when the plan was saved, so a list of plans needs no recount. */
export const planSummarySchema = z
  .object({
    need: hoursTotal,
    planned: hoursTotal,
    vacant: hoursTotal,
    coveredPercent: z.number().int().min(0).max(100),
    people: z.number().int().min(0),
    placedByShift: z.record(rosterShiftCodeSchema, z.number().int().min(0)),
    /** The mark of the placements (`fingerprint` in the domain): the board is "as approved" while it has this mark. */
    fingerprint: z.string().max(40),
  })
  .strict();
export type PlanSummary = z.infer<typeof planSummarySchema>;

// Conversation -------------------------------------------------------------------------------------------------------

/** `thread.kind`: on a ticket, on a planned PM, on a machine, a room an admin made, or two people (0060). */
export const THREAD_KINDS = ['ticket', 'pm', 'machine', 'room', 'direct'] as const;
export type ThreadKind = (typeof THREAD_KINDS)[number];

/** `message.kind`: written by a person, or posted by the app when the work changed. */
export const MESSAGE_KINDS = ['text', 'system'] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

/** `thread_member.role`. */
export const THREAD_MEMBER_ROLES = ['member', 'admin'] as const;
export type ThreadMemberRole = (typeof THREAD_MEMBER_ROLES)[number];

/** The longest message body the database takes. */
export const MESSAGE_BODY_MAX = 4000;

/** The most bytes a shared photo or document may keep in its `file` row (0060). */
export const ATTACHMENT_MAX_BYTES = 10_485_760;
/** The longest `file.name`. */
export const FILE_NAME_MAX = 120;

/** `thread.direct_key`: the two person ids of a direct conversation, the smaller first. */
export const directKey = (a: string, b: string): string =>
  [a.toLowerCase(), b.toLowerCase()].sort().join(':');

/** The ticket events that become a system line in the ticket's thread (ADR 0125). */
export const SYSTEM_EVENTS = [
  'raised',
  'started',
  'paused',
  'resumed',
  'closed',
  'cancelled',
  'reopened',
] as const;
export type SystemEvent = (typeof SYSTEM_EVENTS)[number];

/**
 * `message.payload` (ADR 0125): ids and codes only, never a name. A text message may carry `mentions`; a system line
 * carries the ticket event it mirrors.
 */
export const messagePayloadSchema = z
  .object({
    mentions: z.array(id).max(20).optional(),
    event: z.enum(SYSTEM_EVENTS).optional(),
    eventSeq: z.number().int().min(1).optional(),
    actorPersonId: id.nullable().optional(),
    reason: z.string().max(60).nullable().optional(),
  })
  .strict();
export type MessagePayload = z.infer<typeof messagePayloadSchema>;

/** `file.kind`; `document` is an office file or PDF shared in a conversation. */
export const FILE_KINDS = [
  'pdf',
  'photo',
  'voice',
  'signature',
  'import',
  'logo',
  'document',
] as const;
export type FileKind = (typeof FILE_KINDS)[number];

// Dashboards ---------------------------------------------------------------------------------------------------------

/** Who can own a role dashboard: every sign-in role; `board` is the TV. */
export const DASHBOARD_OWNER_ROLES = LOGIN_ROLES;

/** The roles a person's dashboard can be shared with, read-only (`dashboard.shared_with`, migration 0055, ADR 0121). */
export const DASHBOARD_SHARE_ROLES = LOGIN_ROLES;

/** The most cards the database lets one dashboard hold (the screen warns well before). */
export const DASHBOARD_MAX_ITEMS = 24;

const key = z.string().regex(/^[a-z][a-z0-9._-]{0,59}$/);
const cell = z.number().int().min(0).max(100);

/**
 * One card of `dashboard.items`: which catalogue entry, drawn how, over which scope, and where it sits on the grid.
 * `widget` and `shape` are keys of the catalogue in code; a key the catalogue no longer has is skipped by the screen.
 */
export const dashboardItemSchema = z
  .object({
    widget: key,
    shape: key,
    scope: z.record(z.string().max(40), z.union([z.string().max(120), z.number(), z.boolean()])),
    w: cell.min(1),
    h: cell.min(1),
    x: cell,
    y: cell,
  })
  .strict();
export const dashboardItemsSchema = z.array(dashboardItemSchema).max(DASHBOARD_MAX_ITEMS);
export type DashboardItem = z.infer<typeof dashboardItemSchema>;

// Glossary -----------------------------------------------------------------------------------------------------------

/** `glossary_term.direction`: the language and script of the word as typed or spoken. */
export const GLOSSARY_DIRECTIONS = ['gu', 'gu-Latn', 'hi', 'hi-Latn', 'en'] as const;
export type GlossaryDirection = (typeof GLOSSARY_DIRECTIONS)[number];
