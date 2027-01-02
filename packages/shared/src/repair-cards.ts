import { z } from 'zod';

/**
 * Repair cards (ADR 0167): a manual's alarm row as a card, and the check a person makes before its steps are shown
 * step by step on a machine. The power state, role and hazard of every step are set by that person, never guessed.
 */

/** The power states a person may set on a step, safest first. */
export const CARD_POWER_STATES = [
  'locked_out',
  'powered_guards_closed',
  'powered_guard_open',
] as const;
export const CARD_ROLES = ['fitter', 'electrician'] as const;
export const CARD_STATUSES = ['read', 'checked', 'blocked'] as const;
export const CARD_BLOCK_REASONS = [
  'codes_unsure',
  'sign_unsure',
  'restricted',
  'interlock',
  'wrong_reported',
] as const;

const signalExpectSchema = z
  .object({
    code: z.string(),
    sign: z.enum(['=', '≠']).nullable(),
    value: z.union([z.literal(0), z.literal(1)]).nullable(),
  })
  .strict();

const cardLineSchema = z
  .object({
    text: z.string(),
    group: z.string().nullable(),
    lang: z.enum(['en', 'zh']),
    translated: z.boolean(),
    signals: z.array(signalExpectSchema),
  })
  .strict();

const cardStepSchema = cardLineSchema
  .extend({
    power: z.enum(CARD_POWER_STATES).nullable(),
    role: z.enum(CARD_ROLES).nullable(),
    hazard: z.string().nullable(),
  })
  .strict();

export const alarmCardSchema = z
  .object({
    version: z.literal(1),
    code: z.string(),
    title: z.string(),
    meaning: z.string().nullable(),
    meaningSignals: z.array(signalExpectSchema),
    conditions: z.array(cardLineSchema),
    steps: z.array(cardStepSchema),
    page: z.number().int().min(1).nullable(),
  })
  .strict();

/** A card as the manager who checks it sees it: every line, whatever its status. */
export const manualCardSchema = z
  .object({
    id: z.guid(),
    documentId: z.guid(),
    status: z.enum(CARD_STATUSES),
    blocked: z.array(z.enum(CARD_BLOCK_REASONS)),
    card: alarmCardSchema,
    machineIds: z.array(z.guid()),
    checkedAt: z.string().nullable(),
  })
  .strict();
export type ManualCard = z.infer<typeof manualCardSchema>;

/** A person's check: power state, role and hazard for every step, in order, and the machines it holds for. */
export const manualCardCheckBodySchema = z
  .object({
    steps: z
      .array(
        z
          .object({
            power: z.enum(CARD_POWER_STATES),
            role: z.enum(CARD_ROLES),
            hazard: z.string().trim().min(3).max(200),
          })
          .strict(),
      )
      // A card is at most 64 KB (migration 0087) and a step is well over 64 bytes, so no card has 1000 steps.
      .max(1000),
    machineIds: z.array(z.guid()).min(1).max(200),
  })
  .strict();
export type ManualCardCheckBody = z.infer<typeof manualCardCheckBodySchema>;
