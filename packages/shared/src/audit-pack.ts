import { z } from 'zod';
import { calendarDay } from './plant-settings.js';

/**
 * The Audit pack's registers and the controlled-form header a plant sets for each (ADR 0145). ISO prescribes no
 * form layout: an auditor looks for a form number, a revision, who prepared and approved it, and an untouched
 * edit history. The plant types those once under the setting `audit.forms`; nothing here is one company's numbers.
 */
export const AUDIT_REGISTERS = [
  'machines',
  'pm',
  'breakdowns',
  'kpis',
  'trend',
  'calibration',
  'spares',
  'changes',
] as const;
export type AuditRegisterId = (typeof AUDIT_REGISTERS)[number];

const line = z.string().trim().max(80);

/** One register's header. A blank field prints as NOT SET on the page and is listed on the cover. */
export const auditFormSchema = z
  .object({
    formNo: line.optional(),
    /** The document's own title, printed under the company name (Bhaven's review row 24). */
    title: line.optional(),
    revision: line.optional(),
    revisionDate: calendarDay.optional(),
    preparedBy: line.optional(),
    approvedBy: line.optional(),
  })
  .strict();
export type AuditForm = z.infer<typeof auditFormSchema>;

export const auditFormsSchema = z
  .object({
    machines: auditFormSchema.optional(),
    pm: auditFormSchema.optional(),
    /** The PM report sheet a technician files at the machine (its PDF prints this number). */
    pmReport: auditFormSchema.optional(),
    breakdowns: auditFormSchema.optional(),
    kpis: auditFormSchema.optional(),
    trend: auditFormSchema.optional(),
    calibration: auditFormSchema.optional(),
    spares: auditFormSchema.optional(),
    changes: auditFormSchema.optional(),
  })
  .strict();
export type AuditForms = z.infer<typeof auditFormsSchema>;

/** The period an audit pack covers: plant dates, `from` on or before `to`, at most 400 days. */
export const auditPeriodSchema = z
  .object({
    from: calendarDay,
    to: calendarDay,
  })
  .refine((p) => p.from <= p.to, { message: 'from is after to' })
  .refine((p) => Date.parse(p.to) - Date.parse(p.from) <= 400 * 86_400_000, {
    message: 'Choose a period of at most 400 days',
  });

const registerId = z.enum(AUDIT_REGISTERS);

/** One register as the Audit pack screen shows it: how ready it is, what is missing, and where to fix it. */
export const auditRegisterSummarySchema = z.object({
  id: registerId,
  title: z.string(),
  clauses: z.string(),
  rows: z.number(),
  /** Header fields the plant has not set, by label. */
  headerMissing: z.array(z.string()),
  /** The register's own gaps, in words. */
  gaps: z.array(z.string()),
  /** 0 to 100: half for the five header fields set, half for a register with no gaps. */
  ready: z.number(),
});
export type AuditRegisterSummary = z.infer<typeof auditRegisterSummarySchema>;

/** The five figures the screen leads with, for one period. A figure the plant never recorded is null. */
export const auditPackFiguresSchema = z.object({
  pmCompliance: z.number().nullable(),
  breakdowns: z.number(),
  mttr: z.number().nullable(),
  mtbf: z.number().nullable(),
  availability: z.number().nullable(),
});
export type AuditPackFigures = z.infer<typeof auditPackFiguresSchema>;

export const auditPackSummarySchema = z.object({
  from: z.string(),
  to: z.string(),
  previous: z.object({ from: z.string(), to: z.string() }),
  ready: z.number(),
  registers: z.array(auditRegisterSummarySchema),
  forms: auditFormsSchema,
  figures: auditPackFiguresSchema,
  previousFigures: auditPackFiguresSchema,
});
export type AuditPackSummary = z.infer<typeof auditPackSummarySchema>;
