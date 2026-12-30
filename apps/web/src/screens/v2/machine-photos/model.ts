import {
  PLATE_FIELDS,
  PLATE_NUMBER_FIELDS,
  plateNumber,
  type FoundSpec,
  type PlateField,
  type PlateValue,
  type SourceKind,
} from '@uptimo/shared/machine-plate';
import {
  specFieldOf,
  type Envelope,
  type MachineModelBody,
  type MachineModelPage,
  type SpecKey,
} from '@uptimo/shared/machine-specs';

/**
 * Add a machine from photos (ADR 0380): what the person checks and what is saved. A value read off the plate starts
 * ticked only when it was clear; one found online starts unticked, with its page beside it. Nothing unticked or blank
 * is saved, and a value the person corrects is ticked by the correcting.
 */

/** One plate field as the person checks it: `value` is what they see and may correct; `read` what the plate gave. */
export interface PlateRow {
  key: PlateField;
  value: string;
  read: string | null;
  ticked: boolean;
  doubt: string | null;
}

/** Every plate field, in the screen's order; a field the reader gave nothing for is an empty row to type into. */
export function plateRows(values: readonly PlateValue[]): PlateRow[] {
  return PLATE_FIELDS.map((key) => {
    const read = values.find((v) => v.key === key);
    return {
      key,
      value: read?.value ?? '',
      read: read?.value ?? null,
      ticked: Boolean(read?.ticked && read.value),
      doubt: read?.doubt ?? null,
    };
  });
}

/** A correction is a confirmation: the row is ticked as it is typed, and unticked when emptied. */
export const corrected = <R extends { value: string; ticked: boolean }>(
  row: R,
  value: string,
): R => ({
  ...row,
  value,
  ticked: value.trim() !== '',
});

type PlatePatch = Partial<Record<PlateField, string | number>>;

/** What the ticked plate values save on the machine, and the number fields whose text is not a number in their unit. */
export function platePatch(rows: readonly PlateRow[]): { patch: PlatePatch; bad: PlateField[] } {
  const patch: PlatePatch = {};
  const bad: PlateField[] = [];
  for (const row of rows) {
    const text = row.value.trim();
    if (!row.ticked || text === '') continue;
    if (!PLATE_NUMBER_FIELDS.includes(row.key)) {
      patch[row.key] = text;
      continue;
    }
    const number = plateNumber(text, row.key);
    if (number === null) bad.push(row.key);
    else patch[row.key] = number;
  }
  return { patch, bad };
}

/** One value found online as the person checks it, with the page it is on and what the model holds now. */
export interface WebRow {
  key: SpecKey;
  value: string;
  found: string;
  ticked: boolean;
  url: string;
  title: string | null;
  quote: string;
  kind: SourceKind;
  /** The value the model already holds, shown beside the new one; null when it has none. */
  saved: string | null;
}

export function webRows(found: readonly FoundSpec[], page: MachineModelPage | null): WebRow[] {
  return found.map((spec) => {
    const saved = page?.model?.specs[spec.key]?.value;
    return {
      key: spec.key,
      value: String(spec.value),
      found: String(spec.value),
      ticked: false,
      url: spec.url,
      title: spec.title,
      quote: spec.quote,
      kind: spec.sourceKind,
      saved: saved === undefined ? null : String(saved),
    };
  });
}

/** The site's name for the link's words: "makino.com". */
export function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** A new model takes the envelope most of its found sizes belong to; a saved model keeps its own. */
function envelopeOf(rows: readonly WebRow[], page: MachineModelPage): Envelope {
  if (page.model) return page.model.envelope;
  const turning = rows.filter((row) => specFieldOf(row.key).envelope === 'turning').length;
  const table = rows.filter((row) => specFieldOf(row.key).envelope === 'table').length;
  return turning > table ? 'turning' : 'table';
}

type BodySpec = NonNullable<MachineModelBody['specs'][SpecKey]>;

/** One ticked value as the model saves it; a corrected value was typed, so it carries no page. Null: not valid. */
function specOf(row: WebRow): BodySpec | null {
  const text = row.value.trim();
  const value = specFieldOf(row.key).text ? text : Number(text.replace(',', '.'));
  if (typeof value === 'number' && !(Number.isFinite(value) && value > 0)) return null;
  if (value === '') return null;
  const source = text === row.found ? { url: row.url, kind: row.kind } : null;
  return { value, source };
}

/**
 * The model's save body with the ticked online values: every other value the model holds is kept (an absent key is
 * kept). Null when nothing is ticked; `bad` names a value that is not a valid number.
 */
export function modelBody(
  rows: readonly WebRow[],
  page: MachineModelPage,
  make: string | null,
): { body: MachineModelBody | null; bad: SpecKey[] } {
  const specs: MachineModelBody['specs'] = {};
  const bad: SpecKey[] = [];
  for (const row of rows) {
    if (!row.ticked) continue;
    const spec = specOf(row);
    if (spec) specs[row.key] = spec;
    else bad.push(row.key);
  }
  if (Object.keys(specs).length === 0) return { body: null, bad };
  return { body: { ...headOf(rows, page, make), specs }, bad };
}

/** The model's own fields: a saved model keeps its name, make, envelope and other names. */
function headOf(rows: readonly WebRow[], page: MachineModelPage, make: string | null) {
  const model = page.model;
  return {
    name: model?.name ?? page.name,
    make: model ? model.make : make?.trim() || null,
    envelope: envelopeOf(rows, page),
    aliases: model?.aliases ?? [],
  };
}

/** A phone photo is shrunk before it goes up: its long side to this many pixels, as a JPEG. */
export const PHOTO_LONG_SIDE = 2000;

/** The size a photo is drawn at so its long side is at most `PHOTO_LONG_SIDE`; a smaller photo keeps its size. */
export function shrunkSize(width: number, height: number): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= PHOTO_LONG_SIDE) return { width, height };
  const scale = PHOTO_LONG_SIDE / long;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export const tickedCount = (rows: readonly { ticked: boolean; value: string }[]): number =>
  rows.filter((row) => row.ticked && row.value.trim() !== '').length;
