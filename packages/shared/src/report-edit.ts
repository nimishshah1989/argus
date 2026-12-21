import { z } from 'zod';
import { calendarDay } from './plant-settings.js';
import { REASON_MAX_LENGTH } from './ticket.js';

const day = calendarDay;
const minutes = z.number().int().min(0).max(100000);
const people = z.array(z.string().uuid()).max(20);
/** A text box: a string sets it, null or blank empties it, left out leaves it as it is. */
const box = (max: number) => z.string().max(max).nullable().optional();

/**
 * An edit of a breakdown's report from the old platform's form (Bhaven's review row 56, ADR 0214): every field it
 * names is set; a field left out stays as it is. Done by and supported by name the whole new lists.
 */
export const editReportSchema = z
  .object({
    reason: z.string().max(REASON_MAX_LENGTH).optional(),
    report: z
      .object({
        date: day.optional(),
        shiftCode: z.string().min(1).max(60).optional(),
        problem: z.string().trim().min(1).max(2000).optional(),
        observedBy: box(200),
        correctiveAction: box(4000),
        doneByPersonIds: people.optional(),
        supportedByPersonIds: people.optional(),
        downtimeMin: minutes.optional(),
        responseMin: minutes.nullable().optional(),
        repairMin: minutes.nullable().optional(),
        breakdownCategory: z.enum(['E', 'M', 'E/M', 'PM']).nullable().optional(),
        maintCode: box(60),
        spareUsed: box(200),
      })
      .strict(),
  })
  .strict();
export type EditReportBody = z.infer<typeof editReportSchema>;
