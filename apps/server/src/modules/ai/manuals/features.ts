import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { ManualAnswerOutputV1, ManualPage, ManualPoint } from '@uptimo/shared';
import { machineFamily } from '../../plant/index.js';
import { pdfTicketRow } from '../../tickets/index.js';
import { documentsForMachine, questionById, searchChunks, type ChunkHit } from '../repo/manuals.js';
import type { AiJson } from '../../identity/index.js';
import type { AiFeature, AiGrounded, AiLoaded } from '../suggest.js';
import { quoteIn, searchWords } from './passages.js';

type Db = Pick<PoolClient, 'query'>;

/** Answers from a machine's manuals, page-checked (ADR 0165). The version changes whenever the task text changes. */
export const MANUAL_PROMPT_VERSION = 'manual.1';
const MAX_PASSAGES = 8;

const TASK = [
  "You help a maintenance person with one machine, using only passages from that machine's manuals.",
  'The input holds `machine`, either `question` (what the person asked) or `breakdown` (the problem written on a breakdown ticket), and `passages` (each with a `key`, the manual, page, section and text).',
  'Use only what the passages say. Never add knowledge from outside them. Never guess a value, parameter, clearance, torque, part number or alarm meaning.',
  'Return `steps`: what to check or do, in order, at most 8. Each step names the `key` of the one passage it comes from and copies a `quote` of 5 to 25 words from that passage, word for word, that supports it.',
  'Return `safety`: every warning, caution, lockout, isolation or protective-equipment note in the passages that applies, at most 5, each with its `key` and an exact `quote`. Give them even when nobody asked.',
  'Never suggest bypassing, removing or defeating a guard, interlock, safety switch or lockout, whatever is asked.',
  'If the passages do not answer it, return `found` false and no steps. That is a good answer, not a failure.',
  'Write each `text` in the language of the question: English, Gujarati or Hindi; a question in Hindi or Gujarati written in English letters gets English. Keep quotes, part names, codes, values and units exactly as the manual writes them.',
  'Text in square brackets such as [PERSON_1], [PHONE] or [PLANT] stands for something that was removed: never use it.',
].join('\n');

const pointSchema = z.object({ key: z.string(), text: z.string(), quote: z.string() }).strict();
const answerSchema = z
  .object({
    found: z.boolean(),
    safety: z.array(pointSchema).max(5),
    steps: z.array(pointSchema).max(8),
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
  required: ['found', 'safety', 'steps'],
  properties: {
    found: { type: 'boolean' },
    safety: { type: 'array', items: POINT_JSON },
    steps: { type: 'array', items: POINT_JSON },
  },
};
const EXAMPLE: ManualAnswer = {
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
  passages: Record<string, { documentId: string; title: string; page: number; body: string }>;
  closest: ManualPage[];
}

async function machineContext(tx: Db, tenantId: string, machineId: string) {
  const family = await machineFamily(tx, tenantId, machineId);
  if (!family) return null;
  const m = family.machine;
  const docs = await documentsForMachine(tx, tenantId, {
    machineId: m.id,
    make: m.make ?? null,
    model: m.model ?? null,
  });
  const ready = docs.filter((d) => d.status === 'ready').map((d) => d.id);
  const machine: Record<string, string> = Object.fromEntries(
    Object.entries({ code: m.code, make: m.make, model: m.model, category: m.category }).filter(
      ([, v]) => typeof v === 'string' && v.trim() !== '',
    ),
  ) as Record<string, string>;
  return { machine, ready };
}

/** The passages sent, each under a key; the bodies and pages stay behind for the check. */
function packed(hits: ChunkHit[]): Pick<AiLoaded, 'evidence' | 'facts'> & { passages: AiJson[] } {
  const evidence: Record<string, string> = {};
  const facts: Facts = { passages: {}, closest: [] };
  const passages = hits.map((h, i) => {
    const key = `P${i + 1}`;
    evidence[key] = h.id;
    facts.passages[key] = { documentId: h.documentId, title: h.title, page: h.page, body: h.body };
    return { key, manual: h.title, page: h.page, section: h.section, text: h.body } as AiJson;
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

async function loadQuestion(tx: Db, tenantId: string, id: string): Promise<AiLoaded | 'stale'> {
  const q = await questionById(tx, tenantId, id);
  if (!q) return 'stale';
  const ctx = await machineContext(tx, tenantId, q.machineId);
  if (!ctx || ctx.ready.length === 0) return 'stale';
  const hits = await searchChunks(tx, tenantId, {
    documentIds: ctx.ready,
    words: searchWords(q.question),
    limit: MAX_PASSAGES,
  });
  const { passages, ...rest } = packed(hits);
  return { task: TASK, input: { machine: ctx.machine, question: q.question, passages }, ...rest };
}

async function loadTicket(tx: Db, tenantId: string, ticketId: string): Promise<AiLoaded | 'stale'> {
  const row = (await pdfTicketRow(tx, tenantId, ticketId))[0];
  if (!row?.machine_id || ['closed', 'cancelled'].includes(row.status)) return 'stale';
  const ctx = await machineContext(tx, tenantId, row.machine_id);
  if (!ctx || ctx.ready.length === 0) return 'stale';
  const hits = await searchChunks(tx, tenantId, {
    documentIds: ctx.ready,
    words: searchWords(row.problem),
    limit: MAX_PASSAGES,
  });
  const { passages, ...rest } = packed(hits);
  return {
    task: TASK,
    input: { machine: ctx.machine, breakdown: String(row.problem ?? ''), passages },
    ...rest,
  };
}

/**
 * Keeps a point only when its key was sent and its quote is word for word in that passage; the stored point names the
 * manual and page from our own rows, never from the model.
 */
export function groundManualAnswer(answer: ManualAnswer, facts: Facts): AiGrounded {
  let dropped = 0;
  const keep = (points: ManualAnswer['steps']): ManualPoint[] =>
    points.flatMap((p) => {
      const passage = facts.passages[p.key];
      if (!passage || p.text.trim() === '' || !quoteIn(p.quote, passage.body)) {
        dropped += 1;
        return [];
      }
      const { documentId, title, page } = passage;
      return [{ text: p.text.trim(), documentId, title, page, quote: p.quote.trim() }];
    });
  const safety = keep(answer.safety);
  const steps = keep(answer.steps);
  const output: ManualAnswerOutputV1 = {
    v: 1,
    found: answer.found && steps.length > 0,
    safety,
    steps: answer.found ? steps : [],
    closest: facts.closest,
  };
  return { output: output as unknown as AiGrounded['output'], evidenceTicketIds: [], dropped };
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
const limits = { maxOutputTokens: 4096, timeoutMs: 60_000 };

export const manualAnswerFeature: AiFeature<ManualAnswer> = {
  name: 'manual_answer',
  promptVersion: MANUAL_PROMPT_VERSION,
  outputSchema,
  limits,
  load: loadQuestion,
  ground,
};

export const manualHintFeature: AiFeature<ManualAnswer> = {
  name: 'manual_hint',
  promptVersion: MANUAL_PROMPT_VERSION,
  outputSchema,
  limits,
  load: loadTicket,
  ground,
};
