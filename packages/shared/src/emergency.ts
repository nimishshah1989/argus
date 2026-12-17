import { z } from 'zod';

/**
 * The emergency button (ADR 0185): one press of the red SOS button raises an emergency, the plant's chain is told at
 * once, rounds repeat until someone answers "I'm going", and a supervisor or a safety officer closes it.
 */

export const EMERGENCY_KINDS = ['unknown', 'fire', 'medical', 'gas', 'other'] as const;
export type EmergencyKind = (typeof EMERGENCY_KINDS)[number];
/** The kinds a person can pick; `unknown` is only what an emergency starts as. */
export const EMERGENCY_PICKABLE = ['fire', 'medical', 'gas', 'other'] as const;

export const EMERGENCY_OUTCOMES = ['all_clear', 'handled', 'false_alarm', 'mistake'] as const;
export type EmergencyOutcome = (typeof EMERGENCY_OUTCOMES)[number];
/** What a closer picks; `mistake` is only the presser's own undo in the first seconds. */
export const EMERGENCY_CLOSE_OUTCOMES = ['all_clear', 'handled', 'false_alarm'] as const;

/** How long after the press the presser may still say it was a mistake. */
export const EMERGENCY_MISTAKE_SECONDS = 15;
/** How often an open app asks for open emergencies. */
export const EMERGENCY_POLL_SECONDS = 5;
/** Roles that can sit on the backup list. */
export const EMERGENCY_BACKUP_ROLES = ['supervisor', 'head', 'plant_head', 'admin'] as const;

const uuid = z.string().uuid();
const stamp = z.string();

export const emergencyRaiseSchema = z
  .object({
    /** The phone's own key for this press: a retry with the same key returns the same emergency. */
    clientKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
    machineId: uuid.nullable().optional(),
    cell: z.string().trim().min(1).max(80).nullable().optional(),
    kind: z.enum(EMERGENCY_PICKABLE).optional(),
  })
  .strict();
export type EmergencyRaise = z.infer<typeof emergencyRaiseSchema>;

export const emergencyKindSchema = z.object({ kind: z.enum(EMERGENCY_PICKABLE) }).strict();

export const emergencyCloseSchema = z
  .object({
    outcome: z.enum(EMERGENCY_CLOSE_OUTCOMES),
    injured: z.boolean(),
    note: z.string().trim().min(1).max(500),
  })
  .strict();
export type EmergencyClose = z.infer<typeof emergencyCloseSchema>;

const seconds = z.number().int().min(30).max(600);

/** The `emergency.chain` setting: who is told in round 1, who is added after nobody answered, and the waits. */
export const emergencyChainSchema = z
  .object({
    safetyOfficers: z.array(uuid).max(20),
    /** Every person on site (used the app in the last 10 hours) is told in round 1, whatever their cell or role. */
    everyone: z.boolean(),
    plantHead: z.boolean(),
    shiftSupervisor: z.boolean(),
    cellSupervisor: z.boolean(),
    cellPeople: z.boolean(),
    backupRoles: z.array(z.enum(EMERGENCY_BACKUP_ROLES)).max(4),
    backupPeople: z.array(uuid).max(50),
    waitSeconds: seconds,
    repeatSeconds: seconds,
    maxRounds: z.number().int().min(1).max(30),
  })
  .strict();
export type EmergencyChain = z.infer<typeof emergencyChainSchema>;

export const EMERGENCY_CHAIN_DEFAULT: EmergencyChain = {
  safetyOfficers: [],
  everyone: true,
  plantHead: true,
  shiftSupervisor: true,
  cellSupervisor: true,
  cellPeople: true,
  backupRoles: ['supervisor', 'head', 'admin'],
  backupPeople: [],
  waitSeconds: 60,
  repeatSeconds: 60,
  maxRounds: 10,
};

const who = z.object({ personId: uuid.nullable(), name: z.string().nullable() }).strict();

export const emergencySchema = z
  .object({
    id: uuid,
    kind: z.enum(EMERGENCY_KINDS),
    status: z.enum(['open', 'closed']),
    raisedAt: stamp,
    raisedBy: who,
    machine: z.object({ id: uuid, code: z.string() }).strict().nullable(),
    cell: z.string().nullable(),
    round: z.number().int(),
    alertedCount: z.number().int(),
    responders: z.array(
      z.object({ personId: uuid, name: z.string().nullable(), at: stamp }).strict(),
    ),
    firstResponseAt: stamp.nullable(),
    closedAt: stamp.nullable(),
    closedBy: who.nullable(),
    outcome: z.enum(EMERGENCY_OUTCOMES).nullable(),
    injured: z.boolean().nullable(),
    note: z.string().nullable(),
    /** What the asking login may do with it now. */
    me: z
      .object({
        alerted: z.boolean(),
        responded: z.boolean(),
        mayRespond: z.boolean(),
        mayClose: z.boolean(),
        /** Set while the presser may still mark it a mistake. */
        mistakeUntil: stamp.nullable(),
      })
      .strict(),
  })
  .strict();
export type Emergency = z.infer<typeof emergencySchema>;

export const EMERGENCY_EVENT_TYPES = [
  'raised',
  'alerted',
  'kind',
  'responded',
  'pressed_again',
  'closed',
  'rounds_ended',
] as const;

export const emergencyEventSchema = z
  .object({
    at: stamp,
    type: z.enum(EMERGENCY_EVENT_TYPES),
    /** The person who did it, named; null for the server's own rounds. */
    who: z.string().nullable(),
    round: z.number().int().nullable(),
    kind: z.enum(EMERGENCY_KINDS).nullable(),
    /** For `alerted`: the people told in that round, named, and how many of them have phone push. */
    told: z.array(z.string()).nullable(),
    withPush: z.number().int().nullable(),
  })
  .strict();
export type EmergencyEvent = z.infer<typeof emergencyEventSchema>;

export const emergencyDetailSchema = z
  .object({ emergency: emergencySchema, timeline: z.array(emergencyEventSchema) })
  .strict();
export type EmergencyDetail = z.infer<typeof emergencyDetailSchema>;

export const emergencyActiveSchema = z
  .object({ emergencies: z.array(emergencySchema), pollSeconds: z.number().int() })
  .strict();
export type EmergencyActive = z.infer<typeof emergencyActiveSchema>;

export const emergencyListSchema = z.object({ rows: z.array(emergencySchema) }).strict();
export type EmergencyList = z.infer<typeof emergencyListSchema>;

export const emergencyPersonSchema = z
  .object({
    id: uuid,
    name: z.string(),
    role: z.string(),
    cell: z.string().nullable(),
    push: z.boolean(),
  })
  .strict();

export const emergencySettingsSchema = z
  .object({
    chain: emergencyChainSchema,
    /** People with a login of their own, to pick safety officers and backup people from. */
    people: z.array(emergencyPersonSchema),
    /** Everyone the chain could reach today (any cell), and those of them with no phone push. */
    readiness: z
      .object({
        inChain: z.number().int(),
        withPush: z.number().int(),
        noPush: z.array(z.object({ id: uuid, name: z.string() }).strict()),
      })
      .strict(),
  })
  .strict();
export type EmergencySettings = z.infer<typeof emergencySettingsSchema>;

const P = '/api/v1/emergencies';

/** Reply schema of each emergency route, spread into `REPLY_SCHEMAS`. */
export const EMERGENCY_REPLIES = {
  [`GET ${P}/active`]: emergencyActiveSchema,
  [`GET ${P}`]: emergencyListSchema,
  [`GET ${P}/:id`]: emergencyDetailSchema,
  [`POST ${P}`]: emergencyDetailSchema,
  [`POST ${P}/:id/kind`]: emergencyDetailSchema,
  [`POST ${P}/:id/respond`]: emergencyDetailSchema,
  [`POST ${P}/:id/mistake`]: emergencyDetailSchema,
  [`POST ${P}/:id/close`]: emergencyDetailSchema,
  ['GET /api/v1/settings/emergency']: emergencySettingsSchema,
  ['PUT /api/v1/settings/emergency']: emergencySettingsSchema,
} as const;
