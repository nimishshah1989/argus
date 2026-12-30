import { z } from 'zod';

/**
 * Floor Mode (ADR 0340): the Android app that opens only calls, SMS and Uptimo on a worker's phone during a shift, and
 * the HR screens around it. The phone side follows the contract agreed with the app (phone-server-contract-v1): it
 * links with a one-time code, pulls the company's rules, and sends its log in batches. App names and locations are
 * never sent or stored.
 */

/** The phone's log lines and what each may carry. Anything else is refused as `unknown_type`. */
export const FLOOR_PHONE_EVENTS = [
  'heartbeat',
  'shift_started',
  'phone_check',
  'break_started',
  'break_ended',
  'phone_area_entered',
  'phone_area_left',
  'checked_out',
  'exited_without_code',
  'not_at_work_today',
  'protection_off',
  'protection_on',
  'dnd_switched_off',
  'app_was_off',
  'phone_restarted',
  'switching_off',
  'camera_lock_screen',
  'camera_in_allowed_app',
  'settings_attempt',
  'media_saved',
] as const;
export type FloorPhoneEvent = (typeof FLOOR_PHONE_EVENTS)[number];

/** Lines the server writes itself, and HR's notes. */
export const FLOOR_SERVER_EVENTS = [
  'phone_linked',
  'phone_unlinked',
  'alert_sent',
  'alert_cleared',
  'note',
] as const;
export type FloorServerEvent = (typeof FLOOR_SERVER_EVENTS)[number];

export const FLOOR_PROTECTIONS = [
  'usage_access',
  'overlay',
  'dnd_access',
  'notifications',
] as const;
export const FLOOR_MODES = ['blocking', 'break', 'phone_area', 'off_shift'] as const;
export const FLOOR_NETWORKS = ['wifi', 'mobile', 'none'] as const;

const howStart = z.enum(['tap', 'entry_code', 'roster']);
/** The Floor app's own version, sent again after an update so HR's version column stays true. */
const appVersion = z.string().min(1).max(40);
const pct = z.number().int().min(0).max(100);

/** `data` per phone event: unknown keys are dropped, never stored. */
export const FLOOR_EVENT_DATA: Record<FloorPhoneEvent, z.ZodType<Record<string, unknown>>> = {
  heartbeat: z.object({
    battery: pct.optional(),
    charging: z.boolean().optional(),
    network: z.enum(FLOOR_NETWORKS).optional(),
    mode: z.enum(FLOOR_MODES).optional(),
    appVersion: appVersion.optional(),
  }),
  shift_started: z.object({ how: howStart.optional() }),
  phone_check: z.object({
    passed: z.boolean(),
    failed: z
      .array(z.string().regex(/^[a-z_]{2,30}$/))
      .max(12)
      .optional(),
    android: z.string().max(20).optional(),
    model: z.string().max(80).optional(),
    screens: z.number().int().min(1).max(4).optional(),
    appVersion: appVersion.optional(),
  }),
  break_started: z.object({ minutes: z.number().int().min(1).max(120).optional() }),
  break_ended: z.object({ how: z.enum(['tap', 'entry_code', 'timeout']).optional() }),
  phone_area_entered: z.object({}),
  phone_area_left: z.object({}),
  checked_out: z.object({ how: z.enum(['exit_code']).optional() }),
  exited_without_code: z.object({}),
  not_at_work_today: z.object({}),
  protection_off: z.object({ what: z.enum(FLOOR_PROTECTIONS) }),
  protection_on: z.object({ what: z.enum(FLOOR_PROTECTIONS) }),
  dnd_switched_off: z.object({}),
  app_was_off: z.object({
    seconds: z
      .number()
      .int()
      .min(0)
      .max(7 * 86_400)
      .optional(),
    reason: z.enum(['user_requested', 'force_stopped', 'crash']).nullable().optional(),
  }),
  phone_restarted: z.object({}),
  switching_off: z.object({ battery: pct.optional() }),
  camera_lock_screen: z.object({}),
  camera_in_allowed_app: z.object({}),
  settings_attempt: z.object({}),
  // A screenshot, photo, video or recording was saved: the kind and the phone's mode only, never a file name or picture.
  media_saved: z.object({
    kind: z.enum(['screenshot', 'photo', 'video', 'screen_recording', 'picture']),
    mode: z.enum(['blocking', 'break', 'phone_area']),
  }),
};

export const FLOOR_BATCH_MAX = 500;
/** A phone time this far ahead of the server is refused (`bad_time`). */
export const FLOOR_FUTURE_MS = 24 * 3600_000;
/** An event that arrives this long after it happened is marked delayed. */
export const FLOOR_DELAYED_MS = 2 * 60_000;
/** A phone clock this far from the server's is shown to HR. */
export const FLOOR_CLOCK_WARN_S = 5 * 60;
/** A pairing code works this long, once. */
export const FLOOR_PAIR_MINUTES = 10;
export const FLOOR_PAIR_CODE = /^[A-HJ-NP-Z2-9]{12}$/;
export const FLOOR_TOKEN = /^fd_[A-Za-z0-9_-]{43}$/;

export const floorPairSchema = z
  .object({
    code: z
      .string()
      .transform((s) => s.replace(/[\s-]/g, '').toUpperCase())
      .pipe(z.string().regex(FLOOR_PAIR_CODE)),
    installId: z.guid(),
    model: z.string().trim().max(80).optional(),
    android: z.string().trim().max(20).optional(),
    appVersion: z.string().trim().max(20).optional(),
    screens: z.number().int().min(1).max(4).optional(),
  })
  .strict();
export type FloorPair = z.infer<typeof floorPairSchema>;

/** One event as the phone sends it; `data` is checked per type by the server, so a bad line never sinks the batch. */
export const floorEventInSchema = z.object({
  id: z.guid(),
  type: z.string().max(40),
  atPhone: z.iso.datetime({ offset: true }),
  elapsedMs: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  bootId: z.guid().optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});
export type FloorEventIn = z.infer<typeof floorEventInSchema>;

export const floorEventsSchema = z
  .object({ events: z.array(floorEventInSchema).max(FLOOR_BATCH_MAX) })
  .strict();

/** The company's Floor Mode rules (setting `floor.rules`). Not secret: the code key is kept apart. */
export const floorRulesSchema = z
  .object({
    allowSms: z.boolean(),
    cameraInUptimo: z.boolean(),
    autoPhoneArea: z.boolean(),
    /** Android package names the company allows on the floor (its ERP, an attendance app). */
    allowedPackages: z
      .array(
        z
          .string()
          .regex(/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/)
          .max(150),
      )
      .max(30),
    /** Web hosts that may open inside the Uptimo window. */
    webHosts: z
      .array(
        z
          .string()
          .regex(/^([a-z0-9-]+\.)+[a-z]{2,}$/)
          .max(253),
      )
      .max(30),
    breakMinutes: z.number().int().min(1).max(60),
    graceSeconds: z.number().int().min(10).max(300),
    rssiMin: z.number().int().min(-110).max(-30),
    /** Minutes without a report before a phone shows as "Stopped reporting" and the alert goes out. */
    quietMinutes: z.number().int().min(5).max(120),
    alertLeftWithoutCode: z.boolean(),
    alertProtectionOff: z.boolean(),
    alertQuiet: z.boolean(),
    /** Roles whose people get the alerts (built-in role names or plant-made role ids). */
    alertRoles: z.array(z.string().min(1).max(60)).max(20),
  })
  .strict();
export type FloorRules = z.infer<typeof floorRulesSchema>;

export const FLOOR_RULES_DEFAULT: FloorRules = {
  allowSms: true,
  cameraInUptimo: false,
  autoPhoneArea: true,
  allowedPackages: [],
  webHosts: [],
  breakMinutes: 10,
  graceSeconds: 30,
  rssiMin: -85,
  quietMinutes: 15,
  alertLeftWithoutCode: true,
  alertProtectionOff: true,
  alertQuiet: true,
  alertRoles: ['plant_head', 'admin'],
};

/** What the HR screen shows for a person now. The worst is "check", never a violation. */
export const FLOOR_STATUSES = [
  'left_without_code',
  'quiet',
  'protection_off',
  'not_started',
  'switched_off',
  'delayed',
  'on_break',
  'phone_area',
  'on_floor',
  'waiting',
  'checked_out',
  'not_at_work',
  'off_shift',
  'no_phone',
] as const;
export type FloorStatus = (typeof FLOOR_STATUSES)[number];
/** Statuses that put a person in "Need a look". */
export const FLOOR_PROBLEMS: readonly FloorStatus[] = [
  'left_without_code',
  'quiet',
  'protection_off',
  'not_started',
];

export const floorNoteSchema = z
  .object({ aboutId: z.guid().nullable().optional(), text: z.string().trim().min(1).max(1000) })
  .strict();

export const floorScreenSchema = z.object({ label: z.string().trim().min(1).max(80) }).strict();

export const floorExportQuerySchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  /** One person's rows only (the person's page); the whole plant without it. */
  personId: z.guid().optional(),
});

export const FLOOR_CODE_KINDS = ['entry', 'break', 'exit'] as const;
export type FloorCodeKind = (typeof FLOOR_CODE_KINDS)[number];
