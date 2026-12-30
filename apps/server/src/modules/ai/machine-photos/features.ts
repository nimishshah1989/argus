import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import {
  PLATE_FIELDS,
  groundLookup,
  modelLookupOutputSchema,
  plateReadOutputSchema,
  plateValues,
  type ModelLookupOutput,
  type PlateReadOutput,
} from '@uptimo/shared/machine-plate';
import { SPEC_FIELDS, SPEC_KEYS, modelKey } from '@uptimo/shared/machine-specs';
import { capacityModelEn } from '@uptimo/shared/i18n/capacity-model.en';
import { machinePhoto } from '../../files/index.js';
import { machineMakeModels } from '../../plant/index.js';
import type { AiImage } from '../provider.js';
import { checkOnPages, httpsFetch, type PageFetch } from './page-check.js';
import type { AiFeature, AiGrounded, AiLoaded } from '../suggest.js';

type Db = Pick<PoolClient, 'query'>;

/** The prompt versions: a change to a task's words is a new version, so an old answer is never read as a new one. */
// plate.2 / lookup.2: Qwen3-VL and Nova on Bedrock (ADR 0383).
export const PLATE_PROMPT_VERSION = 'plate.3';
export const LOOKUP_PROMPT_VERSION = 'lookup.3';

/** Bedrock and Anthropic take a picture up to about 3.75 MB; the phone screen shrinks photos well below that. */
export const MAX_PHOTO_BYTES = 3_500_000;
export const PHOTO_TYPES: readonly AiImage['mediaType'][] = [
  'image/jpeg',
  'image/png',
  'image/webp',
];

/**
 * The subject id of a model as the plant spells it (`modelKey`): the same id on every machine of the model, so one
 * lookup serves them all (ADR 0380). A UUID shape made from a hash, since a subject id is a UUID.
 */
export function modelSubjectId(key: string): string {
  const hex = createHash('sha256').update(`machine-model:${key}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** ADR 0384: these fixed words go through the redaction scan, so they name no common login word (floor, board...). */
export const PLATE_TASK = [
  'You read the details plate (nameplate) of one industrial machine from a photo taken in a factory in India.',
  'The plate may be worn, oily, scratched, at an angle or partly cut off, and may be in English, Japanese, German, Chinese, Korean, Hindi or another language.',
  `Return one entry in \`fields\` for each of these keys: ${PLATE_FIELDS.join(', ')}.`,
  'make: the maker (company) of the machine. model: its model or type designation. serial: its serial or machine number. year: the year it was made. controller, controllerModel, controllerSerial: the CNC control, only when the plate prints it. powerKw: the total or main motor power. capacityKva: the electrical capacity in kVA.',
  '`value` is copied exactly as printed, characters and units as on the plate. Translate a label to find the field, never a value. Never convert a unit: power printed as 10 HP is returned as "10 HP".',
  'Never guess. When the plate has no such line, or any character of it cannot be read for certain, give the characters you can see only if the whole value is certain; otherwise `value` is null.',
  '`clear` is true only when every character of the value is plainly legible. When it is not, say why in `doubt` in a few plain words (worn, oil, glare, cut off, not in English).',
  'If the photo shows no machine plate (a person, the ground, a screen, a blur), return `isPlate` false and no fields.',
].join('\n');

const PLATE_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['isPlate', 'fields'],
  properties: {
    isPlate: { type: 'boolean' },
    fields: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['key', 'value', 'clear', 'doubt'],
        properties: {
          key: { type: 'string', enum: [...PLATE_FIELDS] },
          value: { type: ['string', 'null'] },
          clear: { type: 'boolean' },
          doubt: { type: ['string', 'null'] },
        },
      },
    },
  },
};

/** Reads a machine's details plate from its photo (ADR 0380). The photo is the subject; the answer is checked here. */
export const machinePlateFeature: AiFeature<PlateReadOutput> = {
  name: 'machine_plate',
  promptVersion: PLATE_PROMPT_VERSION,
  route: 'plate',
  outputSchema: {
    name: 'read_plate',
    description: "The values printed on a machine's details plate.",
    jsonSchema: PLATE_JSON_SCHEMA,
    zod: plateReadOutputSchema,
    example: { isPlate: false, fields: [] },
  },
  limits: { maxOutputTokens: 2_000, timeoutMs: 60_000 },
  async load(tx: Db, _tenantId: string, fileId: string): Promise<AiLoaded | 'stale'> {
    const photo = await machinePhoto(tx, fileId);
    const mediaType = PHOTO_TYPES.find((type) => type === photo?.mime);
    if (!photo || !mediaType || photo.content.length > MAX_PHOTO_BYTES) return 'stale';
    return {
      task: PLATE_TASK,
      input: { fields: [...PLATE_FIELDS] },
      images: [{ mediaType, data: photo.content.toString('base64') }],
    };
  },
  async ground(_tx, _tenantId, output): Promise<AiGrounded> {
    return { output: { values: plateValues(output) }, evidenceTicketIds: [], dropped: 0 };
  },
};

/** How the lookup opens a cited page; tests swap it so no test reaches the internet. */
let pageFetch: PageFetch = httpsFetch;
export const setPageFetch = (fetchPage: PageFetch): void => {
  pageFetch = fetchPage;
};

const LOOKUP_TASK = [
  'You look up the published specifications of one industrial machine model on the web.',
  'The input holds `make` and `model` exactly as a factory typed them, and `specs`: the keys wanted, each with its meaning and unit.',
  'Search for the maker’s own specification page or brochure first; a dealer listing or catalogue only when the maker has none.',
  'Return in `found` only values a page you found states for this exact model. Never a value from a different model, size or variant of the series, and never one you remember or estimate: a guess is worse than nothing.',
  'Each entry: the spec `key`, the `value` exactly as the page prints the figure, in the unit given (leave out a value the page gives only in another unit), the page `url` exactly as you cited it, its `title`, and a `quote` of the words on that page the value comes from.',
  'Every value is checked against its page: the page must name the model and print the figure with its unit, or the value is thrown away.',
  'Leave out a spec you did not find: never an entry with an empty or null value or url. An empty `found` is a good answer.',
].join('\n');

const LOOKUP_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['found'],
  properties: {
    found: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['key', 'value', 'url', 'title', 'quote'],
        properties: {
          key: { type: 'string', enum: [...SPEC_KEYS] },
          value: { type: ['number', 'string'] },
          url: { type: 'string' },
          title: { type: ['string', 'null'] },
          quote: { type: 'string' },
        },
      },
    },
  },
};

const specsWanted = () =>
  SPEC_FIELDS.map((field) => ({
    key: field.key,
    meaning: capacityModelEn[`spec.${field.key}` as keyof typeof capacityModelEn] ?? field.key,
    unit: field.unit === '' ? 'text' : field.unit,
  }));

/**
 * Looks a machine model up online by its make and model words only (ADR 0380): no serial, code, photo or company name
 * is ever in the input. A value is kept only when its page, opened by the server, names the model and prints the
 * figure with its unit (ADR 0383, 0384).
 */
export const modelLookupFeature: AiFeature<ModelLookupOutput> = {
  name: 'model_lookup',
  promptVersion: LOOKUP_PROMPT_VERSION,
  route: 'lookup',
  webSearch: { maxUses: 5 },
  outputSchema: {
    name: 'model_specs',
    description: 'Published specifications of one machine model, each with the page it is on.',
    jsonSchema: LOOKUP_JSON_SCHEMA,
    zod: modelLookupOutputSchema,
    example: { found: [] },
  },
  limits: { maxOutputTokens: 8_000, timeoutMs: 120_000 },
  async load(tx: Db, tenantId: string, subjectId: string): Promise<AiLoaded | 'stale'> {
    const machine = (await machineMakeModels(tx, tenantId)).find(
      (m) => modelSubjectId(modelKey(m.model ?? '')) === subjectId,
    );
    if (!machine?.model) return 'stale';
    const make = machine.make?.trim() || null;
    return {
      task: LOOKUP_TASK,
      input: { make, model: machine.model.trim(), specs: specsWanted() },
      facts: { make, model: machine.model.trim() },
    };
  },
  async ground(_tx, _tenantId, output, loaded): Promise<AiGrounded> {
    const facts = loaded.facts as { make: string | null; model: string };
    // ADR 0384: Nova often cites nothing when it answers in JSON; the page itself, opened here, is the proof.
    const cited = groundLookup(output, facts.make);
    const checked = await checkOnPages(cited.found, facts.model, pageFetch);
    const searched = [facts.make, facts.model].filter(Boolean).join(' ');
    return {
      output: { searched, found: checked.kept },
      evidenceTicketIds: [],
      dropped: cited.dropped + checked.dropped,
    };
  },
};
