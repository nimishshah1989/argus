import { z } from 'zod';
import { FLOOR_STATUSES } from './floor.js';

/** What the Floor Mode routes answer (ADR 0340). Times are ISO strings. */

const iso = z.string();
const P = '/api/v1/floor';

export const floorConfigSchema = z.object({
  configVersion: z.number().int(),
  person: z.object({ id: z.guid(), name: z.string() }).nullable(),
  codes: z.object({
    secret: z.string(),
    secretVersion: z.number().int(),
    previousSecret: z.string().nullable(),
    previousValidUntil: iso.nullable(),
  }),
  allowSms: z.boolean(),
  cameraInUptimo: z.boolean(),
  autoPhoneArea: z.boolean(),
  allowedPackages: z.array(z.string()),
  webHosts: z.array(z.string()),
  breakMinutes: z.number().int(),
  graceSeconds: z.number().int(),
  rssiMin: z.number().int(),
  heartbeatSeconds: z.number().int(),
  shift: z.object({ start: iso, end: iso, code: z.string().nullable() }).nullable(),
  nextShift: z.object({ start: iso, end: iso, code: z.string().nullable() }).nullable(),
});
export type FloorConfig = z.infer<typeof floorConfigSchema>;

export const floorPairReplySchema = z.object({
  deviceToken: z.string(),
  deviceId: z.guid(),
  kind: z.enum(['phone', 'screen']),
  person: z.object({ id: z.guid(), name: z.string() }).nullable(),
  /** A code screen gets no config: it never sees the key. */
  config: floorConfigSchema.nullable(),
});

export const floorEventsReplySchema = z.object({
  accepted: z.number().int(),
  duplicates: z.number().int(),
  rejected: z.array(z.object({ id: z.string(), reason: z.string() })),
  configVersion: z.number().int(),
  serverTime: iso,
});

export const floorScreenCodesSchema = z.object({
  label: z.string(),
  entry: z.string(),
  break: z.string(),
  exit: z.string(),
  /** Seconds until these codes change. */
  changesIn: z.number().int(),
  serverTime: iso,
});

export const floorLinkCodeSchema = z.object({
  code: z.string(),
  /** The text to put in the QR: `UPTIMO-PAIR:<base url>:<code>`. */
  qr: z.string(),
  expiresAt: iso,
});

const shiftOut = z.object({ code: z.string().nullable(), start: iso, end: iso }).nullable();
const phoneOut = z
  .object({
    id: z.guid(),
    model: z.string().nullable(),
    android: z.string().nullable(),
    appVersion: z.string().nullable(),
    linkedAt: iso.nullable(),
    /** Who made the pair code, on a person's page only. */
    linkedBy: z.string().nullable().optional(),
    clockOffsetS: z.number().int().nullable(),
  })
  .nullable();

export const floorLivePersonSchema = z.object({
  personId: z.guid(),
  name: z.string(),
  cell: z.string().nullable(),
  status: z.enum(FLOOR_STATUSES),
  since: iso.nullable(),
  lastHeard: iso.nullable(),
  battery: z.number().int().nullable(),
  charging: z.boolean().nullable(),
  breakUntil: iso.nullable(),
  protection: z.array(z.string()),
  shift: shiftOut,
  phone: phoneOut,
});
export type FloorLivePerson = z.infer<typeof floorLivePersonSchema>;

export const floorLiveSchema = z.object({
  now: iso,
  timeZone: z.string(),
  quietMinutes: z.number().int(),
  people: z.array(floorLivePersonSchema),
  counts: z.record(z.string(), z.number().int()),
  /** Active people with no linked phone (not listed one by one). */
  noPhone: z.number().int(),
  /** Those people by name, so HR can link a phone from the list (S76). */
  noPhonePeople: z.array(
    z.object({ personId: z.guid(), name: z.string(), cell: z.string().nullable() }),
  ),
});
export type FloorLive = z.infer<typeof floorLiveSchema>;

const segment = z.object({ kind: z.string(), start: iso, end: iso });

export const floorSummarySchema = z.object({
  startedAt: iso.nullable(),
  startedHow: z.string().nullable(),
  endedAt: iso.nullable(),
  endedHow: z.string().nullable(),
  breaks: z.number().int(),
  breakMinutes: z.number().int(),
  phoneAreaVisits: z.number().int(),
  phoneAreaMinutes: z.number().int(),
  quietMinutes: z.number().int(),
  quietGaps: z.number().int(),
  protectionOffMinutes: z.number().int(),
  leftWithoutCode: z.boolean(),
  notAtWork: z.boolean(),
  segments: z.array(segment),
});

export const floorLineSchema = z.object({
  id: z.guid(),
  type: z.string(),
  source: z.enum(['phone', 'hr', 'server']),
  at: iso,
  receivedAt: iso,
  delayed: z.boolean(),
  data: z.record(z.string(), z.unknown()),
  notes: z.array(z.object({ id: z.guid(), by: z.string(), at: iso, text: z.string() })),
});
export type FloorLine = z.infer<typeof floorLineSchema>;

export const floorPersonLogSchema = z.object({
  person: z.object({ id: z.guid(), name: z.string(), cell: z.string().nullable() }),
  day: z.string(),
  timeZone: z.string(),
  now: floorLivePersonSchema,
  shift: shiftOut,
  summary: floorSummarySchema.nullable(),
  lines: z.array(floorLineSchema),
  /** Notes written on the day that are about no single line. */
  dayNotes: z.array(z.object({ id: z.guid(), by: z.string(), at: iso, text: z.string() })),
  phone: phoneOut,
  phones: z.array(
    z.object({
      id: z.guid(),
      model: z.string().nullable(),
      linkedAt: iso.nullable(),
      unlinkedAt: iso.nullable(),
      reason: z.string().nullable(),
    }),
  ),
  installs: z.number().int(),
  month: z.object({
    daysStarted: z.number().int(),
    leftWithoutCode: z.number().int(),
    quietAlerts: z.number().int(),
    quietMinutes: z.number().int(),
    protectionOff: z.number().int(),
  }),
});
export type FloorPersonLog = z.infer<typeof floorPersonLogSchema>;

export const floorRulesReplySchema = z.object({
  rules: z.record(z.string(), z.unknown()),
  key: z.object({ version: z.number().int(), madeAt: iso }),
  screens: z.array(
    z.object({
      id: z.guid(),
      label: z.string(),
      linkedAt: iso.nullable(),
      lastSeenAt: iso.nullable(),
    }),
  ),
});

const okSchema = z.object({ ok: z.literal(true) });

export const FLOOR_REPLIES = {
  [`POST ${P}/phone/pair`]: floorPairReplySchema,
  [`GET ${P}/phone/config`]: floorConfigSchema,
  [`POST ${P}/phone/events`]: floorEventsReplySchema,
  [`GET ${P}/screen/codes`]: floorScreenCodesSchema,
  [`GET ${P}/live`]: floorLiveSchema,
  [`GET ${P}/people/:id`]: floorPersonLogSchema,
  [`POST ${P}/people/:id/notes`]: z.object({ id: z.guid() }),
  [`POST ${P}/people/:id/link`]: floorLinkCodeSchema,
  [`DELETE ${P}/phones/:id`]: okSchema,
  [`GET ${P}/rules`]: floorRulesReplySchema,
  [`PUT ${P}/rules`]: floorRulesReplySchema,
  [`POST ${P}/rules/key`]: floorRulesReplySchema,
  [`POST ${P}/screens`]: floorLinkCodeSchema,
  [`GET ${P}/export`]: null,
} as const;
