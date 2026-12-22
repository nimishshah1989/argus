import {
  SPEC_KEYS,
  specFieldOf,
  type Envelope,
  type MachineModelBody,
  type MachineModelPage,
  type SheetProposal,
  type SpecKey,
} from '@uptimo/shared/machine-specs';

/**
 * The specs form's state and what it saves (ADR 0280). A value read off a sheet is saved only once a person ticks it;
 * a value typed in is confirmed by typing it; a saved value emptied is cleared; a blank never becomes a guess.
 */

export interface DraftSpec {
  text: string;
  /** Where the value came from when a sheet gave it; null when it was typed or already saved. */
  read: (SheetProposal & { fileName: string }) | null;
  ticked: boolean;
}

export interface Draft {
  name: string;
  make: string;
  envelope: Envelope;
  aliases: string;
  specs: Record<SpecKey, DraftSpec>;
  /** The values saved when the form opened, to tell a cleared value from one never given. */
  saved: Partial<Record<SpecKey, number | string>>;
}

function draftSpecs(page: MachineModelPage): Pick<Draft, 'specs' | 'saved'> {
  const saved: Draft['saved'] = {};
  const specs = {} as Record<SpecKey, DraftSpec>;
  for (const key of SPEC_KEYS) {
    const value = page.model?.specs[key]?.value;
    if (value !== undefined) saved[key] = value;
    specs[key] = { text: value === undefined ? '' : String(value), read: null, ticked: false };
  }
  return { specs, saved };
}

export function draftOf(page: MachineModelPage): Draft {
  const model = page.model;
  if (!model)
    return { name: page.name, make: '', envelope: 'table', aliases: '', ...draftSpecs(page) };
  return {
    name: model.name,
    make: model.make ?? '',
    envelope: model.envelope,
    aliases: model.aliases.join(', '),
    ...draftSpecs(page),
  };
}

type BodySpec = MachineModelBody['specs'][SpecKey];

/** One value as the body sends it, `undefined` to leave it as it is, or 'bad' when it is not a number it should be. */
function specOf(
  key: SpecKey,
  entry: DraftSpec,
  saved: number | string | undefined,
): BodySpec | 'bad' | undefined {
  const text = entry.text.trim();
  if (text === '') return saved === undefined ? undefined : { value: null, source: null };
  const value = specFieldOf(key).text ? text : Number(text);
  if (typeof value === 'number' && !(Number.isFinite(value) && value > 0)) return 'bad';
  if (!entry.read && value === saved) return undefined;
  const source = entry.read
    ? { fileName: entry.read.fileName.slice(0, 200), page: entry.read.page }
    : null;
  return { value, source };
}

/** What Save sends (null while a value is not a number), and how many read values are left unticked (not sent). */
export function bodyOf(draft: Draft): { body: MachineModelBody | null; unticked: number } {
  let unticked = 0;
  let bad = false;
  const specs: MachineModelBody['specs'] = {};
  for (const key of SPEC_KEYS) {
    const entry = draft.specs[key];
    if (entry.read && !entry.ticked) {
      unticked += 1;
      continue;
    }
    const spec = specOf(key, entry, draft.saved[key]);
    if (spec === 'bad') bad = true;
    else if (spec !== undefined) specs[key] = spec;
  }
  if (bad || draft.name.trim() === '') return { body: null, unticked };
  const aliases = draft.aliases
    .split(',')
    .map((a) => a.trim())
    .filter((a) => a !== '');
  return {
    body: {
      name: draft.name.trim(),
      make: draft.make.trim() === '' ? null : draft.make.trim(),
      envelope: draft.envelope,
      aliases,
      specs,
    },
    unticked,
  };
}
