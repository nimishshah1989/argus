import { z } from 'zod';
import { SPEC_KEYS, specFieldOf, type SpecKey } from './machine-specs.js';

/**
 * A machine added from photos (ADR 0380): the photo of its details plate is read by Claude in India (Amazon Bedrock,
 * Mumbai), and its make and model words alone are looked up online. Nothing read or found is saved until a person
 * ticks it: plate values go to the machine's own columns, values found online to its model's specs with their link.
 * A value that cannot be read stays blank; it is never guessed.
 */

/** The machine columns a plate can fill, in the order the screen lists them. */
export const PLATE_FIELDS = [
  'make',
  'model',
  'serial',
  'year',
  'controller',
  'controllerModel',
  'controllerSerial',
  'powerKw',
  'capacityKva',
] as const;
export type PlateField = (typeof PLATE_FIELDS)[number];

/** The fields that hold a number: the reading must be a plain number in that unit, or it is left unticked. */
export const PLATE_NUMBER_FIELDS: readonly PlateField[] = ['year', 'powerKw', 'capacityKva'];

/** What the reader returns, as the model is asked for it: one entry per field it looked for. */
export const plateReadOutputSchema = z
  .object({
    /** False when the photo shows no machine plate (a face, a floor, a blur): every field is then ignored. */
    isPlate: z.boolean(),
    fields: z
      .array(
        z
          .object({
            key: z.enum(PLATE_FIELDS),
            /** Exactly as printed; null when the plate has no such line or it cannot be read. */
            value: z.string().max(120).nullable(),
            /** True only when every character was plainly legible. */
            clear: z.boolean(),
            /** Why it is not clear (worn, oil, cut off, not in English), in a few words. */
            doubt: z.string().max(120).nullable(),
          })
          .strict(),
      )
      .max(PLATE_FIELDS.length * 2),
  })
  .strict();
export type PlateReadOutput = z.infer<typeof plateReadOutputSchema>;

/** One field as the person checks it: the value to show, whether it starts ticked, and why not. */
export const plateValueSchema = z
  .object({
    key: z.enum(PLATE_FIELDS),
    value: z.string().nullable(),
    ticked: z.boolean(),
    doubt: z.string().nullable(),
  })
  .strict();
export type PlateValue = z.infer<typeof plateValueSchema>;

export const PLATE_STATUSES = ['reading', 'ready', 'failed'] as const;
export const plateReadingReplySchema = z
  .object({
    status: z.enum(PLATE_STATUSES),
    problem: z.string().nullable(),
    values: z.array(plateValueSchema),
  })
  .strict();
export type PlateReadingReply = z.infer<typeof plateReadingReplySchema>;

export const plateReadBodySchema = z.object({ fileId: z.guid() }).strict();
export type PlateReadBody = z.infer<typeof plateReadBodySchema>;

/** Whether each half can run for this company now, and in plain words why not. */
const switchSchema = z.object({ available: z.boolean(), reason: z.string().nullable() }).strict();
export const photoReadingReplySchema = z
  .object({ plate: switchSchema, lookup: switchSchema })
  .strict();
export type PhotoReadingReply = z.infer<typeof photoReadingReplySchema>;

/** How much a link is worth: the maker's own page, a dealer or listing, or anything else. */
export const SOURCE_KINDS = ['maker', 'dealer', 'other'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

const filled = (value: unknown): boolean =>
  typeof value === 'number' || (typeof value === 'string' && value.trim() !== '');
const usableEntry = (entry: unknown): boolean =>
  typeof entry === 'object' &&
  entry !== null &&
  filled((entry as { value?: unknown }).value) &&
  filled((entry as { url?: unknown }).url);

/** What the lookup returns, as the model is asked for it. */
export const modelLookupOutputSchema = z
  .object({
    /** ADR 0384: an entry with no value or no url is skipped, so one empty entry never refuses the rest. */
    found: z.preprocess(
      (found) => (Array.isArray(found) ? found.filter(usableEntry) : found),
      z
        .array(
          z
            .object({
              key: z.enum(SPEC_KEYS),
              /** In the spec's own unit (mm, kg, rpm, kW, nos); the taper as text. */
              value: z.union([z.number(), z.string().max(40)]),
              /** The page the value is on: it must be one of the search results. */
              url: z.string().max(500),
              title: z.string().max(200).nullable(),
              /** The words on that page the value comes from. */
              quote: z.string().max(300),
            })
            .strict(),
        )
        .max(SPEC_KEYS.length * 2),
    ),
  })
  .strict();
export type ModelLookupOutput = z.infer<typeof modelLookupOutputSchema>;

export const foundSpecSchema = z
  .object({
    key: z.enum(SPEC_KEYS),
    value: z.union([z.number(), z.string()]),
    url: z.string(),
    title: z.string().nullable(),
    quote: z.string(),
    sourceKind: z.enum(SOURCE_KINDS),
  })
  .strict();
export type FoundSpec = z.infer<typeof foundSpecSchema>;

export const LOOKUP_STATUSES = ['none', 'reading', 'ready', 'failed'] as const;
export const modelLookupReplySchema = z
  .object({
    status: z.enum(LOOKUP_STATUSES),
    problem: z.string().nullable(),
    /** The words searched for: the machine's make and model, nothing else. */
    searched: z.string().nullable(),
    found: z.array(foundSpecSchema),
  })
  .strict();
export type ModelLookupReply = z.infer<typeof modelLookupReplySchema>;

const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** A printed number as a number: "7.5", "7,5", "7.5 kW" when the unit is the field's own; anything else is null. */
export function plateNumber(raw: string, field: PlateField): number | null {
  const unit = field === 'powerKw' ? 'kw' : field === 'capacityKva' ? 'kva' : '';
  const text = squash(raw).toLowerCase().replace(',', '.');
  const match = /^(\d+(?:\.\d+)?)\s*([a-z]*)$/.exec(text);
  if (!match) return null;
  if (match[2] !== '' && match[2] !== unit) return null;
  return inRange(Number(match[1]), field);
}

/** A year from 1900 to next year; any other number above zero and up to a million. */
function inRange(value: number, field: PlateField): number | null {
  if (!Number.isFinite(value)) return null;
  if (field !== 'year') return value > 0 && value <= 1_000_000 ? value : null;
  const latest = new Date().getUTCFullYear() + 1;
  return Number.isInteger(value) && value >= 1900 && value <= latest ? value : null;
}

/**
 * The reading as the person checks it. A value starts ticked only when the reader called it clear and, for a number,
 * it is a plain number in the field's unit ("10 HP" for power is shown but not ticked: it is not kW). A field read
 * twice keeps its first reading. Not a plate: nothing is offered.
 */
export function plateValues(output: PlateReadOutput): PlateValue[] {
  if (!output.isPlate) return [];
  const seen = new Map<PlateField, PlateReadOutput['fields'][number]>();
  for (const field of output.fields) if (!seen.has(field.key)) seen.set(field.key, field);
  return PLATE_FIELDS.map((key) => checkedValue(key, seen.get(key)));
}

function checkedValue(
  key: PlateField,
  read: PlateReadOutput['fields'][number] | undefined,
): PlateValue {
  const value = read?.value != null && squash(read.value) !== '' ? squash(read.value) : null;
  if (read === undefined || value === null)
    return { key, value: null, ticked: false, doubt: read?.doubt ?? null };
  const number = PLATE_NUMBER_FIELDS.includes(key) ? plateNumber(value, key) : 0;
  if (number === null)
    return { key, value, ticked: false, doubt: 'Not a plain number in the right unit' };
  if (!read.clear) return { key, value, ticked: false, doubt: read.doubt ?? 'Not fully legible' };
  return clearValue(key, value);
}

/** ADR 0384 item 8: a serial read as certain was wrong on a real plate, so a person always checks it. */
const clearValue = (key: PlateField, value: string): PlateValue =>
  key === 'serial'
    ? { key, value, ticked: false, doubt: 'Check against the photo' }
    : { key, value, ticked: true, doubt: null };

const hostOf = (url: string): string | null => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
      ? parsed.hostname.toLowerCase().replace(/^www\./, '')
      : null;
  } catch {
    return null;
  }
};

/** The make as it would sit in a domain: letters and digits of its first word ("ACME Machine Tools" -> "acme"). */
const makeSlug = (make: string): string =>
  (make.toLowerCase().match(/[a-z0-9]+/g) ?? [''])[0]!.slice(0, 40);

/** A known shop or listing site: never the maker's own page, whatever its words say. */
const LISTING =
  /(indiamart|tradeindia|alibaba|made-in-china|ebay|amazon|machinio|exapro|surplus|used|dealer)/;

/**
 * How much a link is worth, decided here and not by the reader: the maker's own domain is `maker`, a listing or
 * dealer site is `dealer`, anything else `other`.
 */
export function sourceKindOf(url: string, make: string | null): SourceKind {
  const host = hostOf(url);
  if (!host) return 'other';
  if (LISTING.test(host)) return 'dealer';
  const slug = make ? makeSlug(make) : '';
  return slug.length >= 3 && host.split('.').some((part) => part.includes(slug))
    ? 'maker'
    : 'other';
}

/** A value of the kind and size its spec takes: text for the taper, else a positive number not past a million. */
function specValue(key: SpecKey, value: number | string): number | string | null {
  if (specFieldOf(key).text === true)
    return typeof value === 'string' && squash(value) !== '' ? squash(value) : null;
  const number = typeof value === 'number' ? value : Number(squash(value).replace(',', '.'));
  return Number.isFinite(number) && number > 0 && number <= 1_000_000 ? number : null;
}

/**
 * What the lookup found, as candidates (ADR 0384): a value of the right kind, on an https page, with a quote. Maker's
 * page first. Whether the page backs it, and which value of a spec wins, the server decides by opening the page.
 */
export function groundLookup(
  output: ModelLookupOutput,
  make: string | null,
): { found: FoundSpec[]; dropped: number } {
  const found: FoundSpec[] = [];
  let dropped = 0;
  for (const item of output.found) {
    const value = specValue(item.key, item.value);
    if (
      value === null ||
      !item.url.startsWith('https://') ||
      hostOf(item.url) === null ||
      squash(item.quote) === ''
    ) {
      dropped += 1;
      continue;
    }
    found.push({
      key: item.key,
      value,
      url: item.url,
      title: item.title,
      quote: squash(item.quote),
      sourceKind: sourceKindOf(item.url, make),
    });
  }
  const rank: Record<SourceKind, number> = { maker: 0, other: 1, dealer: 2 };
  found.sort((a, b) => rank[a.sourceKind] - rank[b.sourceKind]);
  return { found, dropped };
}
