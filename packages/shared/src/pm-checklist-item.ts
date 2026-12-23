import { z } from 'zod';

/**
 * The units a reading may be taken in (ADR 0097). The plant's PM report form measures geometry in millimetres
 * only; the rest are what a machine PM reads off a gauge or a meter, so a head can add such a point in Settings.
 */
export const PM_READING_UNITS = [
  'mm',
  'um',
  'deg',
  'bar',
  'kg/cm2',
  'degC',
  'A',
  'V',
  'rpm',
  '%',
] as const;
export type PmReadingUnit = (typeof PM_READING_UNITS)[number];

const itemId = z.string().min(1).max(200);
const point = z.number().int().positive();
/** The part of the plant's form a point sits in ("Mechanical", "Electrical / Electronics"); absent on older lists. */
const section = z.string().trim().min(1).max(60).optional();

/**
 * One point of a checklist (ADR 0097). A tick without a `label` is shown as "Point N" through i18n. `mandatory`
 * absent means no: a PM cannot be closed while a mandatory tick is undone or a mandatory reading is missing.
 * `min` and `max` are the limits of a reading, both ends allowed; a value outside them is out of limit.
 */
const tickItem = z
  .object({
    id: itemId,
    kind: z.literal('tick'),
    point,
    label: z.string().trim().min(1).max(200).optional(),
    mandatory: z.boolean().optional(),
    section,
  })
  .strict();
const readingItem = z
  .object({
    id: itemId,
    kind: z.literal('reading'),
    point,
    metric: z.string().min(1).max(20),
    label: z.string().min(1).max(120),
    unit: z.enum(PM_READING_UNITS),
    mandatory: z.boolean().optional(),
    min: z.number().finite().optional(),
    max: z.number().finite().optional(),
    section,
  })
  .strict();

export const pmChecklistItemSchema = z
  .discriminatedUnion('kind', [tickItem, readingItem])
  .superRefine((item, ctx) => {
    if (item.kind !== 'reading' || item.min === undefined || item.max === undefined) return;
    if (item.min > item.max)
      ctx.addIssue({
        code: 'custom',
        message: 'The lower limit cannot be above the upper limit',
        path: ['min'],
      });
  });
export type PmChecklistItem = z.infer<typeof pmChecklistItemSchema>;
