import { z } from 'zod';
import { day } from './plant-settings-fields.js';

/**
 * Travel claims (ADR 0420): trips a person logs on the Desk, the company's fixed rates per km, and the month's claim
 * that is sent and signed in the company's approval steps. Money is in paise, distances in km with one decimal.
 */

export const TRAVEL_VEHICLES = ['two_wheeler', 'four_wheeler'] as const;
export type TravelVehicle = (typeof TRAVEL_VEHICLES)[number];
export const travelVehicleSchema = z.enum(TRAVEL_VEHICLES);

export const TRAVEL_STATUSES = ['draft', 'waiting', 'approved', 'refused'] as const;
export type TravelStatus = (typeof TRAVEL_STATUSES)[number];

/** The most times one line may say a trip was made in a day, and the longest single trip. */
export const TRAVEL_MAX_TIMES = 20;
export const TRAVEL_MAX_KM_EACH = 500;
/** The highest rate a company may set: Rs 1,000 per km. */
export const TRAVEL_MAX_RATE_PAISE = 100_000;

/** A claim month: `2026-12`. */
export const travelMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use a month like 2026-12')
  // the database has no year 0; claims begin long after 1900
  .refine((m) => m >= '1900-01', 'Use a month like 2026-12');

const place = z.string().trim().min(1).max(60);
const rate = z.number().int().min(1).max(TRAVEL_MAX_RATE_PAISE).nullable();

/** The company's rates per km, in paise; null until set. */
export const travelRatesSchema = z.object({ twoWheeler: rate, fourWheeler: rate }).strict();
export type TravelRates = z.infer<typeof travelRatesSchema>;

/** One trip as the person logs it. */
export const travelTripBodySchema = z
  .object({
    date: day,
    from: place,
    to: place,
    times: z.number().int().min(1).max(TRAVEL_MAX_TIMES),
    kmEach: z
      .number()
      .positive()
      .max(TRAVEL_MAX_KM_EACH)
      .refine((km) => Math.round(km * 10) === km * 10, 'One decimal at most'),
    vehicle: travelVehicleSchema,
    note: z.string().trim().max(200).optional(),
    /** Logged for someone else ("For:" on New request): needs travel.team. Left out means the caller's own. */
    personId: z.guid().optional(),
  })
  .strict();
export type TravelTripBody = z.infer<typeof travelTripBodySchema>;

/** Send a month for approval. */
export const travelSendSchema = z
  .object({
    month: travelMonthSchema,
    remark: z.string().trim().max(300).optional(),
    personId: z.guid().optional(),
  })
  .strict();
export type TravelSend = z.infer<typeof travelSendSchema>;

/** Sign one step of a claim. */
export const travelSignSchema = z
  .object({
    decision: z.enum(['approved', 'refused']),
    note: z.string().trim().max(200).optional(),
  })
  .strict();
export type TravelSign = z.infer<typeof travelSignSchema>;

export const travelMonthQuerySchema = z
  .object({ month: travelMonthSchema.optional(), person: z.guid().optional() })
  .strict();

const iso = z.string();

export const travelTripSchema = z.object({
  id: z.guid(),
  date: z.string(),
  from: z.string(),
  to: z.string(),
  times: z.number().int(),
  kmEach: z.number(),
  km: z.number(),
  vehicle: travelVehicleSchema,
  ratePaise: z.number().int(),
  amountPaise: z.number().int(),
  note: z.string().nullable(),
});
export type TravelTrip = z.infer<typeof travelTripSchema>;

export const travelSignoffSchema = z.object({
  step: z.string(),
  decision: z.enum(['approved', 'refused']),
  byName: z.string(),
  at: iso,
  note: z.string().nullable(),
});
export type TravelSignoff = z.infer<typeof travelSignoffSchema>;

/** A step of this claim as the reader sees it: who signs it and, once signed, who did. */
export const travelStepSchema = z.object({
  key: z.string(),
  label: z.string(),
  roles: z.array(z.string()),
  signoff: travelSignoffSchema.nullable(),
});

export const travelTotalsSchema = z.object({
  trips: z.number().int(),
  times: z.number().int(),
  km: z.number(),
  amountPaise: z.number().int(),
});
export type TravelTotals = z.infer<typeof travelTotalsSchema>;

/** One person's month: its trips, totals, state, steps, and what the reader may do with it. */
export const travelClaimSchema = z.object({
  /** Null until the month's first trip. */
  id: z.guid().nullable(),
  person: z.object({ id: z.guid(), name: z.string() }),
  month: z.string(),
  status: z.enum(TRAVEL_STATUSES),
  sentAt: iso.nullable(),
  remark: z.string().nullable(),
  trips: z.array(travelTripSchema),
  totals: travelTotalsSchema,
  steps: z.array(travelStepSchema),
  /** Refused at a step: who and why, kept until the month is sent again. */
  refusal: travelSignoffSchema.nullable(),
  mine: z.boolean(),
  canEdit: z.boolean(),
  canSend: z.boolean(),
  /** The step the reader may sign now, or null. */
  signStep: z.string().nullable(),
  /** The trips this reader may change or remove: all of their own month's, else only those they logged. */
  changeable: z.array(z.guid()),
  /** Who may sign the waiting step (roles), or null when not waiting. */
  waitingRoles: z.array(z.string()).nullable(),
});
export type TravelClaim = z.infer<typeof travelClaimSchema>;

/** A place the person went before, with its last km and vehicle: tap to fill the form. */
export const travelRouteSchema = z.object({
  from: z.string(),
  to: z.string(),
  kmEach: z.number(),
  vehicle: travelVehicleSchema,
  uses: z.number().int(),
});
export type TravelRoute = z.infer<typeof travelRouteSchema>;

export const travelMineSchema = z.object({
  claim: travelClaimSchema,
  rates: travelRatesSchema,
  routes: z.array(travelRouteSchema),
  /** The people a supervisor may log for ("For:"); empty for everyone else. */
  people: z.array(z.object({ id: z.guid(), name: z.string() })),
});
export type TravelMine = z.infer<typeof travelMineSchema>;

export const travelTeamRowSchema = z.object({
  personId: z.guid(),
  name: z.string(),
  claimId: z.guid(),
  status: z.enum(TRAVEL_STATUSES),
  sentAt: iso.nullable(),
  trips: z.number().int(),
  km: z.number(),
  amountPaise: z.number().int(),
  /** The label of the step the claim waits on, when it waits. */
  waitingFor: z.string().nullable(),
  /** The roles that may sign that step ("Waiting for a supervisor"), when it waits. */
  waitingRoles: z.array(z.string()).nullable(),
  /** The reader may sign it now. */
  canSign: z.boolean(),
});
export type TravelTeamRow = z.infer<typeof travelTeamRowSchema>;

export const travelTeamSchema = z.object({
  month: z.string(),
  rows: z.array(travelTeamRowSchema),
  totals: travelTotalsSchema,
  rates: travelRatesSchema,
  canSetRates: z.boolean(),
});
export type TravelTeam = z.infer<typeof travelTeamSchema>;

/** One claim as a row of "My requests" (leave, travel and expenses in one list, Nimish 1 Jan). */
export const travelRequestRowSchema = travelTeamRowSchema.extend({
  month: z.string(),
  /** Who signed so far, in order (the screen writes the one-line trail). */
  signoffs: z.array(travelSignoffSchema),
  remark: z.string().nullable(),
  /** ISO time for newest-first order: sent, else last changed. */
  sortAt: iso,
});
export type TravelRequestRow = z.infer<typeof travelRequestRowSchema>;

export const travelRequestsSchema = z.object({
  /** The caller logs their own trips (a login that is a person, with travel.log). */
  canLog: z.boolean(),
  /** The caller may log for someone else ("For:"), with travel.team. */
  canLogForOthers: z.boolean(),
  mine: z.array(travelRequestRowSchema),
  toSign: z.array(travelRequestRowSchema),
});
export type TravelRequests = z.infer<typeof travelRequestsSchema>;

const P = '/api/v1/travel';

export const TRAVEL_REPLIES = {
  [`GET ${P}/rates`]: travelRatesSchema,
  [`PUT ${P}/rates`]: travelRatesSchema,
  [`GET ${P}/mine`]: travelMineSchema,
  [`POST ${P}/trips`]: travelTripSchema,
  [`PUT ${P}/trips/:id`]: travelTripSchema,
  [`DELETE ${P}/trips/:id`]: z.object({ ok: z.literal(true) }),
  [`POST ${P}/send`]: travelClaimSchema,
  [`GET ${P}/team`]: travelTeamSchema,
  [`GET ${P}/requests`]: travelRequestsSchema,
  [`GET ${P}/team/xlsx`]: null,
  [`GET ${P}/claims/:id`]: travelClaimSchema,
  [`POST ${P}/claims/:id/sign`]: travelClaimSchema,
  [`GET ${P}/claims/:id/pdf`]: null,
} as const;

/** Rupees for a paise amount, as the plant writes it: 892.50. */
export function travelRupees(paise: number): string {
  return (paise / 100).toFixed(2);
}
