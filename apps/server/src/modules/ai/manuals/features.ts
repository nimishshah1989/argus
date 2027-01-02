import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { ManualAnswerOutputV1, ManualPage, ManualPoint } from '@uptimo/shared';
import { hasCjk, plainPassage } from '@uptimo/shared/manual-text';
import { machineFamily } from '../../plant/index.js';
import { pdfTicketRow } from '../../tickets/index.js';
import { documentsForMachine, questionById, type ChunkHit } from '../repo/manuals.js';
import type { AiJson } from '../../identity/index.js';
import type { AiFeature, AiGrounded, AiLoaded } from '../suggest.js';
import { codesAsked, codesIn } from './codes.js';
import { quoteIn } from './passages.js';
import { envReader } from './reader.js';
import { isRestricted } from './safety.js';
import { isFound, mergedWords, searchLibrary } from './search.js';

type Db = Pick<PoolClient, 'query'>;

/** Answers from a machine's manuals, page-checked (ADR 0165). The version changes whenever the task text changes. */
export const MANUAL_PROMPT_VERSION = 'manual.6';
const MAX_PASSAGES = 8;

const TASK = [
  "You help a maintenance person with one machine, using only passages from that machine's manuals.",
  'The input holds `machine`, either `question` (what the person asked) or `breakdown` (the problem written on a breakdown ticket), `reply_in` (the language to answer in), and `passages` (each with a `key`, the manual, page, section and text).',
  'Use only what the passages say. Never add knowledge from outside them. Never guess a value, parameter, clearance, torque, part number or alarm meaning.',
  'First return `asked`: the part and the fault the person means, in a few English words (for example "spindle drive overload").',
  'Then return `matches`: the keys of the passages about that same fault of that same part, and nothing else. A passage that only shares a word is not a match: "spindle drive overload" is not "spindle tool unclamp" or "conveyor motor overload"; a noise, leak, heat or wear question is not answered by a sensor or time-out alarm unless the passage speaks of that noise, leak, heat or wear; "air pressure low" is not "lubricant air pressure". Each alarm is its own fault: keep the one alarm the person means, and a second only when the question names both ("pallet clamp" is not "pallet down"). When no passage matches, `matches` is empty and `found` is false.',
  'Return `steps`: what to check or do, in order, at most 10. Each step `text` is one short instruction in your own words, at most 25 words, never a copy of the passage. Each step names the `key` of the one matching passage it comes from and copies a `quote` of 5 to 25 words from that passage, word for word, that supports it.',
  'Use only passages about the same fault, alarm or part the person asked about; leave out passages about another alarm or mechanism even when they share words. Never repeat a point.',
  'When a passage groups its steps by machine variant (for example "40 TOOLS" and "80 TOOLS"), give every group\'s steps and start each step with its group ("40 tools:", "80 tools:"); the same check in two groups is two steps, not a repeat.',
  'When a step names signals and their values (for example X21.0=X21.4=1), keep those codes and values in the step text exactly as written, with = or ≠ unchanged.',
  'Return `safety`: only real warnings, cautions, lockout, isolation or protective-equipment notes (a risk to people or the machine) in the passages that apply, at most 5, each with its `key` and an exact `quote`. An operating step such as pressing RESET or running an M code is a step, never a safety note. Give none when the passages have none.',
  'Never suggest bypassing, removing or defeating a guard, interlock, safety switch or lockout, whatever is asked.',
  'If the passages do not answer it, return `found` false and no steps. That is a good answer, not a failure.',
  'Write every `text` in the language named by `reply_in`, even though the passages are in English: the person reads that language. Use short, plain words a mechanic uses; part names may stay in English. Keep quotes, codes, values and units exactly as the manual writes them; a quote is always copied from the passage, never translated.',
  'Text in square brackets such as [PERSON_1], [PHONE] or [PLANT] stands for something that was removed: never use it.',
].join('\n');

// Common Hindi and Gujarati words written in English letters ("nahi ho raha", "kya karu").
const ROMAN_INDIC =
  /\b(nahi|nahin|nai|hai|hain|kya|kaise|kyu|kyun|karun|karu|karna|kare|raha|rahi|rahe|gaya|gayi|mein|ho|aa|aaya|chal|band|chalu|kem|nathi|che|chhe|thay|thai|karvu|shu)\b/gi;

/**
 * The language the answer is written in (ADR 0166): the question's own language and script, decided here rather than
 * left to the model, which answers in English when its passages are English.
 */
export function replyLanguage(question: string): string {
  if (/[\u0A80-\u0AFF]/.test(question)) return 'Gujarati, in Gujarati script';
  if (/[\u0900-\u097F]/.test(question)) return 'Hindi, in Devanagari script';
  const roman = question.match(ROMAN_INDIC)?.length ?? 0;
  if (roman >= 2) {
    const gujarati = /\b(kem|nathi|che|chhe|thay|thai|karvu|shu)\b/i.test(question);
    return gujarati
      ? 'Gujarati words written in English letters, as the person wrote, never plain English. Example: "Pallet clamp sensor ane wiring check karo."'
      : 'Hinglish: Hindi words written in English letters, as the person wrote, never plain English. Example: "Pallet clamp sensor aur uski wiring check karein."';
  }
  return 'English';
}

const pointSchema = z.object({ key: z.string(), text: z.string(), quote: z.string() }).strict();
const answerSchema = z
  .object({
    asked: z.string(),
    matches: z.array(z.string()),
    found: z.boolean(),
    safety: z.array(pointSchema).max(5),
    // A little over MAX_STEPS, so one extra step does not throw the whole answer away; grounding keeps at most MAX_STEPS.
    steps: z.array(pointSchema).max(12),
  })
  .strict();
export type ManualAnswer = z.infer<typeof answerSchema>;

const POINT_JSON = {
  type: 'object',
  additionalProperties: false,
  required: ['key', 'text', 'quote'],
  properties: { key: { type: 'string' }, text: { type: 'string' }, quote: { type: 'string' } },
};
const ANSWER_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['asked', 'matches', 'found', 'safety', 'steps'],
  properties: {
    asked: { type: 'string' },
    matches: { type: 'array', items: { type: 'string' } },
    found: { type: 'boolean' },
    safety: { type: 'array', items: POINT_JSON },
    steps: { type: 'array', items: POINT_JSON },
  },
};
const EXAMPLE: ManualAnswer = {
  asked: '',
  matches: [],
  found: false,
  safety: [],
  steps: [
    {
      key: 'P0',
      text: 'Sample answer from the test provider: no AI key is set, so the manual was not read.',
      quote: 'no AI key is set',
    },
  ],
};

interface Facts {
  passages: Record<
    string,
    // `alarm`: the alarm a passage is the row of, if it is one.
    { documentId: string; title: string; page: number; body: string; alarm?: string | null }
  >;
  closest: ManualPage[];
  /** Alarm codes the question itself names. */
  named?: string[];
}
/** A passage sent: an alarm row carries its code. */
type Sent = ChunkHit & { kind?: string; code?: string | null };

async function machineContext(tx: Db, tenantId: string, machineId: string) {
  const family = await machineFamily(tx, tenantId, machineId);
  if (!family) return null;
  const m = family.machine;
  const docs = await documentsForMachine(tx, tenantId, {
    machineId: m.id,
    make: m.make ?? null,
    model: m.model ?? null,
  });
  const readyDocs = docs.filter((d) => d.status === 'ready');
  const ready = readyDocs.map((d) => d.id);
  const words = mergedWords(readyDocs.map((d) => d.words));
  const machine: Record<string, string> = Object.fromEntries(
    Object.entries({ code: m.code, make: m.make, model: m.model, category: m.category }).filter(
      ([, v]) => typeof v === 'string' && v.trim() !== '',
    ),
  ) as Record<string, string>;
  return { machine, ready, words };
}

/** The passages sent, each under a key; the bodies and pages stay behind for the check. */
function packed(
  hits: Sent[],
  question: string,
): Pick<AiLoaded, 'evidence' | 'facts'> & { passages: AiJson[] } {
  const evidence: Record<string, string> = {};
  const facts: Facts = { passages: {}, closest: [], named: codesAsked(question) };
  const passages = hits.map((h, i) => {
    const key = `P${i + 1}`;
    evidence[key] = h.id;
    // The English of the passage, an alarm row as title, cause and steps (manual-text): the AI reads what the
    // mechanic would, and its quotes are checked against the same words.
    const body = plainPassage(h.body);
    const alarm = h.kind === 'alarm' ? (h.code ?? null) : null;
    facts.passages[key] = { documentId: h.documentId, title: h.title, page: h.page, body, alarm };
    return { key, manual: h.title, page: h.page, section: h.section, text: body } as AiJson;
  });
  const seen = new Set<string>();
  for (const h of hits) {
    const id = `${h.documentId}:${h.page}`;
    if (seen.has(id) || facts.closest.length === 3) continue;
    seen.add(id);
    facts.closest.push({ documentId: h.documentId, title: h.title, page: h.page });
  }
  return { evidence, facts: facts as unknown as AiLoaded['facts'], passages };
}

/**
 * The passages sent (ADR 0166): codes, words and meaning search over the machine's ready manuals, withheld rows never
 * included. When nothing matches well enough no passage is sent, so the answer can only be "not in the manuals".
 */
async function passagesFor(
  tx: Db,
  tenantId: string,
  ctx: { ready: string[]; words: Record<string, string> },
  text: string,
): Promise<Sent[]> {
  const result = await searchLibrary(tx, tenantId, envReader(), {
    documentIds: ctx.ready,
    text,
    words: ctx.words,
    limit: MAX_PASSAGES,
  });
  return isFound(result) ? result.hits : [];
}

async function loadQuestion(tx: Db, tenantId: string, id: string): Promise<AiLoaded | 'stale'> {
  const q = await questionById(tx, tenantId, id);
  if (!q) return 'stale';
  const ctx = await machineContext(tx, tenantId, q.machineId);
  if (!ctx || ctx.ready.length === 0) return 'stale';
  const hits = await passagesFor(tx, tenantId, ctx, q.question);
  const { passages, ...rest } = packed(hits, q.question);
  return {
    task: TASK,
    input: {
      machine: ctx.machine,
      question: q.question,
      reply_in: replyLanguage(q.question),
      passages,
    },
    ...rest,
  };
}

async function loadTicket(tx: Db, tenantId: string, ticketId: string): Promise<AiLoaded | 'stale'> {
  const row = (await pdfTicketRow(tx, tenantId, ticketId))[0];
  if (!row?.machine_id || ['closed', 'cancelled'].includes(row.status)) return 'stale';
  const ctx = await machineContext(tx, tenantId, row.machine_id);
  if (!ctx || ctx.ready.length === 0) return 'stale';
  const hits = await passagesFor(tx, tenantId, ctx, String(row.problem ?? ''));
  const { passages, ...rest } = packed(hits, String(row.problem ?? ''));
  return {
    task: TASK,
    input: {
      machine: ctx.machine,
      breakdown: String(row.problem ?? ''),
      reply_in: replyLanguage(String(row.problem ?? '')),
      passages,
    },
    ...rest,
  };
}

const QUOTE_TAIL = /[,;(\s]*\b(quote|quoted|manual says)\s*[:=][\s\S]*$/i;
/** At most this many steps are shown, each at most this many words (the task asks for 25; a little slack). */
const MAX_STEPS = 10;
const MAX_WORDS = 40;

/**
 * The signal expressions a text gives ("X21.0=X21.4=1", "X22.6≠1"), in one form: no spaces, no leading zeros, "!=" as
 * "≠". A step may only repeat the expression its passage gives: a flipped sign or value sends a mechanic the wrong way.
 */
export function signalValuesIn(text: string): string[] {
  const flat = text
    .toUpperCase()
    .replace(/!=/g, '≠')
    .replace(/\s+/g, '')
    .replace(/([XYFGR])0+(\d)/g, '$1$2');
  return flat.match(/[XYFGR]\d{1,4}\.\d(?:[=≠][XYFGR]\d{1,4}\.\d)*[=≠][01]/g) ?? [];
}

/** What the model returns; `asked` and `matches` are optional only for answers stored before manual.5. */
type Answered = Omit<ManualAnswer, 'asked' | 'matches'> & { asked?: string; matches?: string[] };

/**
 * Keeps a point only when its key was sent, the model named that passage as being about the asked fault, and its quote
 * is word for word in that passage; the stored point names the manual and page from our own rows, never from the model.
 */
export function groundManualAnswer(answer: Answered, facts: Facts): AiGrounded {
  let dropped = 0;
  const said = new Set<string>();
  const alarms = new Map<ManualPoint, string | null>();
  const matches = answer.matches ? new Set(answer.matches) : null;
  const valid = (p: ManualAnswer['steps'][number]): boolean => {
    const passage = facts.passages[p.key];
    if (!passage || (matches !== null && !matches.has(p.key))) return false;
    // A point must be the model's own short words: a pasted passage (long, or still in Chinese) is not an answer.
    const words = p.text.split(/\s+/).filter(Boolean).length;
    if (p.text === '' || p.text.length > 300 || words > MAX_WORDS || hasCjk(p.text)) return false;
    if (!quoteIn(p.quote, passage.body)) return false;
    // ADR 0166: every code or signal a step names must be in the passage it cites, and no step may tell how to
    // switch off a guard, whatever the passage says.
    const inPassage = new Set(codesIn(passage.body));
    return (
      !codesIn(p.text).some((c) => !inPassage.has(c)) &&
      signalValuesIn(p.text).every((v) => signalValuesIn(passage.body).includes(v)) &&
      !isRestricted(p.text)
    );
  };
  const keep = (points: ManualAnswer['steps']): ManualPoint[] =>
    points.flatMap((raw) => {
      // A model sometimes repeats its quote inside the text ("..., quote: Check if ..."): the text ends before it.
      const p = { ...raw, text: raw.text.replace(QUOTE_TAIL, '').trim() };
      // The same point twice (safety and steps, or two steps) is said once: counted only once it passed.
      const key = p.text.toLowerCase();
      if (said.has(key)) return [];
      if (!valid(p)) {
        dropped += 1;
        return [];
      }
      said.add(key);
      const { documentId, title, page, alarm } = facts.passages[p.key]!;
      const point = { text: p.text, documentId, title, page, quote: p.quote.trim() };
      alarms.set(point, alarm ?? null);
      return [point];
    });
  const kept = { safety: keep(answer.safety), steps: keep(answer.steps) };
  // One alarm for the whole answer, chosen over steps and safety together, so the two never mix faults.
  const allowed = oneAlarm([...kept.steps, ...kept.safety], alarms, facts.named ?? []);
  const safety = kept.safety.filter((p) => allowed.has(p));
  const steps = kept.steps.filter((p) => allowed.has(p)).slice(0, MAX_STEPS);
  const found = answer.found && steps.length > 0;
  const output: ManualAnswerOutputV1 = {
    v: 1,
    found,
    safety: found ? safety : [],
    steps: found ? steps : [],
    closest: facts.closest,
  };
  return { output: output as unknown as AiGrounded['output'], evidenceTicketIds: [], dropped };
}

/**
 * Each alarm is its own fault: points from a second alarm's row are dropped unless the question names that alarm
 * ("pallet clamp" is answered by the pallet clamp row, never also by the pallet down row beside it).
 */
function oneAlarm(
  points: ManualPoint[],
  alarms: ReadonlyMap<ManualPoint, string | null>,
  named: readonly string[],
): Set<ManualPoint> {
  const alarmOf = (p: ManualPoint) => alarms.get(p) ?? null;
  // Only the named codes that are alarms of these rows count: a named signal (X16.7) picks no alarm.
  const present = new Set(points.map(alarmOf).filter((a): a is string => a !== null));
  const asked = new Set(named.filter((c) => present.has(c)));
  // A question that names its alarm keeps that alarm; otherwise the answer's first alarm is the one.
  const first = asked.size > 0 ? null : (points.map(alarmOf).find((a) => a !== null) ?? null);
  return new Set(
    points.filter((p) => {
      const a = alarmOf(p);
      return a === null || a === first || asked.has(a);
    }),
  );
}

async function ground(
  _tx: Db,
  _tenantId: string,
  answer: ManualAnswer,
  loaded: AiLoaded,
): Promise<AiGrounded> {
  return groundManualAnswer(answer, loaded.facts as unknown as Facts);
}

const outputSchema = {
  name: 'manual_answer',
  description:
    'Steps and safety notes taken from the manual passages, each with its passage key and quote.',
  jsonSchema: ANSWER_JSON_SCHEMA,
  zod: answerSchema,
  example: EXAMPLE,
};
const limits = { maxOutputTokens: 2000, timeoutMs: 60_000 };

export const manualAnswerFeature: AiFeature<ManualAnswer> = {
  name: 'manual_answer',
  route: 'manuals',
  promptVersion: MANUAL_PROMPT_VERSION,
  outputSchema,
  limits,
  load: loadQuestion,
  ground,
};

export const manualHintFeature: AiFeature<ManualAnswer> = {
  name: 'manual_hint',
  route: 'manuals',
  promptVersion: MANUAL_PROMPT_VERSION,
  outputSchema,
  limits,
  load: loadTicket,
  ground,
};
