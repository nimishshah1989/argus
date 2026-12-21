import { z } from 'zod';
import { blank, num } from './form.js';

/** The field shapes the plant-settings contracts share. */

export const code = z.string().trim().min(1).max(40);
export const name = z.string().trim().min(1).max(120);
export const text = z.string().trim().max(120).nullable();
export const id = z.string().uuid();
export const nullableId = z.preprocess(blank, id.nullable());
export const sort = num(z.number().int().min(0).max(9999));
/** A real calendar date: `2026-02-30` is refused, whether the engine rolls it over or calls it invalid. */
const isRealDay = (v: string): boolean => {
  const date = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === v;
};
export const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-11-14')
  .refine(isRealDay, 'That date does not exist');
export const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 08:00');
