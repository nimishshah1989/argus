import { z } from 'zod';
import { blank, dropBlanks, flag, num } from './form.js';
import { day, id, nullableId } from './plant-settings-fields.js';
import { SERVICE_MAX_MONTHS, assetKindSchema, type AssetKind } from './plant-registers.js';

/**
 * Settings > Services (ADR 0343): the company's own service types under three headings, one reminder per heading,
 * and the lines on machines, where one line may be saved for several machines at once.
 */

/** The three headings of the Services page, in its order. AMC and warranty share one heading. */
export const SERVICE_GROUPS = ['amc', 'legal', 'calibration'] as const;
export type ServiceGroup = (typeof SERVICE_GROUPS)[number];
export const serviceGroupSchema = z.enum(SERVICE_GROUPS);

/** The heading a register kind sits under. */
export const groupOfKind = (kind: AssetKind): ServiceGroup =>
  kind === 'warranty' ? 'amc' : (kind as ServiceGroup);

/** The register kinds under one heading. */
export const kindsOfGroup = (group: ServiceGroup): readonly AssetKind[] =>
  group === 'amc' ? ['amc', 'warranty'] : [group];

/** Tests and calibrations fall due again after their months; contracts end. */
export const isDueKind = (kind: AssetKind): boolean => kind === 'legal' || kind === 'calibration';

/** The four AMC types every company starts with (migration 0153, the plant's old tool's defaults). */
export const DEFAULT_SERVICE_TYPES: ReadonlyArray<{ kind: AssetKind; name: string }> = [
  { kind: 'amc', name: 'AMC (Comprehensive)' },
  { kind: 'amc', name: 'AMC (Non-comprehensive)' },
  { kind: 'warranty', name: 'Extended warranty' },
  { kind: 'amc', name: 'Service contract' },
];

const typeName = z.string().trim().min(1).max(80);
const typeForm = z.preprocess(blank, z.string().trim().max(40).nullable());
const typeMonths = num(z.number().int().min(1).max(SERVICE_MAX_MONTHS).nullable());

export const serviceTypeCreateSchema = dropBlanks(
  z
    .object({ kind: assetKindSchema, name: typeName, form: typeForm, months: typeMonths })
    .partial({ form: true, months: true })
    .strict(),
);
export type ServiceTypeCreate = z.infer<typeof serviceTypeCreateSchema>;

/** A type's kind never changes (its lines would change heading); it is switched off, never deleted. */
export const serviceTypePatchSchema = z
  .object({ name: typeName, form: typeForm, months: typeMonths, active: flag })
  .partial()
  .strict();
export type ServiceTypePatch = z.infer<typeof serviceTypePatchSchema>;

export const serviceTypeReplySchema = z
  .object({
    id,
    kind: assetKindSchema,
    name: z.string(),
    form: z.string().nullable(),
    months: z.number().int().nullable(),
    active: z.boolean(),
  })
  .strict();
export type ServiceTypeReply = z.infer<typeof serviceTypeReplySchema>;

/** Days before a line ends or falls due that the Action Center starts nudging (the platform default is 15). */
const remindDays = num(z.number().int().min(0).max(365));

export const serviceRemindSchema = z
  .object({ group: serviceGroupSchema, days: remindDays })
  .strict();
export type ServiceRemind = z.infer<typeof serviceRemindSchema>;

export const serviceRemindReplySchema = z
  .object({ amc: z.number().int(), legal: z.number().int(), calibration: z.number().int() })
  .strict();
export type ServiceRemindReply = z.infer<typeof serviceRemindReplySchema>;

const lineText = z.preprocess(blank, z.string().trim().max(120).nullable());

/** What a line on a machine holds, as the machine page card and the upload send it. */
const lineFields = {
  serviceTypeId: id,
  startsOn: day,
  months: num(z.number().int().min(1).max(SERVICE_MAX_MONTHS)),
  vendor: lineText,
  reference: lineText,
  notRenewing: flag,
  ownerPersonId: nullableId,
};

/** A new line: one row per machine named, linked as one contract when there are several. */
export const serviceLineCreateSchema = z
  .object({
    ...lineFields,
    machineIds: z.array(id).min(1).max(500),
  })
  .partial({ vendor: true, reference: true, notRenewing: true, ownerPersonId: true })
  .strict();
export type ServiceLineCreate = z.infer<typeof serviceLineCreateSchema>;

/**
 * A change to a line. A line shared by several machines asks first: `all` changes every machine on the contract,
 * `one` changes only this machine and takes it out of the contract. A line on one machine sends `one`.
 */
export const serviceLineScopeSchema = z.enum(['all', 'one']);
export type ServiceLineScope = z.infer<typeof serviceLineScopeSchema>;
export const serviceLinePatchSchema = z
  .object({ ...lineFields, scope: serviceLineScopeSchema })
  .partial()
  .required({ scope: true })
  .strict();
export type ServiceLinePatch = z.infer<typeof serviceLinePatchSchema>;

/** The rows a line write changed, as the register lists them. */
export const serviceLinesReplySchema = z.object({ ids: z.array(id) }).strict();
export type ServiceLinesReply = z.infer<typeof serviceLinesReplySchema>;

/** The Services routes' replies (the types go through the generic settings resource). */
/** One register line as Analytics' Contracts and tests reads it (ADR 0344): the end (AMC, warranty) or due day. */
export const serviceExpiryLineSchema = z
  .object({
    id,
    machineId: id.nullable(),
    kind: assetKindSchema,
    type: z.string(),
    form: z.string().nullable(),
    vendor: z.string().nullable(),
    endsOn: day.nullable(),
    notRenewing: z.boolean(),
    remindDays: z.number().int(),
  })
  .strict();
export type ServiceExpiryLine = z.infer<typeof serviceExpiryLineSchema>;

/** The plant's machines (scrapped left out) and every line, for `GET /api/v1/services/expiry`. */
export const serviceExpiryReplySchema = z
  .object({
    machines: z.array(z.object({ id, code: z.string() }).strict()),
    lines: z.array(serviceExpiryLineSchema),
  })
  .strict();
export type ServiceExpiryReply = z.infer<typeof serviceExpiryReplySchema>;

export const SERVICE_REPLIES = {
  'GET /api/v1/services/expiry': serviceExpiryReplySchema,
  'GET /api/v1/settings/services/remind': serviceRemindReplySchema,
  'PUT /api/v1/settings/services/remind': serviceRemindReplySchema,
  'POST /api/v1/settings/services/lines': serviceLinesReplySchema,
  'PATCH /api/v1/settings/services/lines/:id': serviceLinesReplySchema,
} as const;

/** The last day of a contract of `months` from `start`: 12 months from 1 Jan ends 31 Dec (clamped month ends). */
export function serviceEnd(start: string, months: number, due: boolean): string {
  const [y, m, d] = start.split('-').map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const at = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last)));
  if (!due) at.setUTCDate(at.getUTCDate() - 1);
  return at.toISOString().slice(0, 10);
}
