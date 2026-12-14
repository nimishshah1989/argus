import type { PoolClient } from 'pg';
import { extractText, getDocumentProxy } from 'unpdf';
import { z } from 'zod';
import {
  SETUP_DOCUMENT_MAX_CHARS,
  SETUP_DOCUMENT_MAX_PAGES,
  SETUP_TEMPLATES,
  isSetupDocumentStep,
  setupHeaderKey,
  type SetupReadOutput,
  type SetupTemplateStep,
} from '@uptimo/shared';
import type { AiFeature, AiGrounded, AiJson, AiLoaded } from '../../ai/index.js';
import { setupDocumentPages } from '../repo.js';
import { STEP_NAMES, readTable, type Cell, type FileProblem, type Table } from './file.js';

type Db = Pick<PoolClient, 'query'>;

/**
 * Reading a document into a setup list (ADR 0136). The PDF never leaves the server: its text is taken out here, the
 * AI job removes names and numbers from that text (D22), and only then is it sent. What comes back is checked value
 * by value against the page it claims to come from, and then goes through the same preview as a spreadsheet.
 */
export const SETUP_READ_VERSION = 'setup-read.1';

/** The most rows one reading returns; a longer answer is refused, not cut. */
const MAX_ROWS = 60;

const TASK = [
  'You copy one list out of a document into rows.',
  'The input holds `list` (the list that is wanted), `columns` (the only columns allowed, each with what belongs in it) and `pages` (the text of each page, with its number).',
  `Return one row for each entry of that list that the pages show, in the order they appear, at most ${MAX_ROWS} rows.`,
  'For each row give the number of the page it is on, and its cells: the column name exactly as given, and the value copied exactly as the page writes it.',
  'Never translate, correct, complete, convert or guess a value. Leave a column out when the page does not state it.',
  'Text in square brackets such as [PERSON_1], [PHONE] or [PLANT] stands for something that was removed: never use it as a value.',
  'If the pages do not show such a list, return no rows.',
].join('\n');

const answerSchema = z
  .object({
    rows: z
      .array(
        z
          .object({
            page: z.number().int(),
            cells: z.array(z.object({ column: z.string(), value: z.string() }).strict()),
          })
          .strict(),
      )
      .max(MAX_ROWS),
  })
  .strict();
export type SetupReadAnswer = z.infer<typeof answerSchema>;

const ANSWER_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['rows'],
  properties: {
    rows: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['page', 'cells'],
        properties: {
          page: { type: 'integer' },
          cells: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['column', 'value'],
              properties: { column: { type: 'string' }, value: { type: 'string' } },
            },
          },
        },
      },
    },
  },
};

const isPdf = (bytes: Buffer): boolean => bytes.subarray(0, 5).toString('latin1') === '%PDF-';

/** The text of each page of a PDF, or why it cannot be read. A scan has pages and no text. */
export async function pdfPages(bytes: Buffer): Promise<string[] | FileProblem> {
  if (!isPdf(bytes)) return { problem: 'Choose a PDF file.' };
  let pages: string[];
  try {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    pages = (await extractText(pdf, { mergePages: false })).text;
  } catch {
    return { problem: 'This PDF could not be opened. Save it again as a PDF and upload it.' };
  }
  if (pages.length > SETUP_DOCUMENT_MAX_PAGES)
    return {
      problem: `This PDF has ${pages.length} pages; one reading takes ${SETUP_DOCUMENT_MAX_PAGES}. Split it and upload the part that holds the list.`,
    };
  const chars = pages.reduce((sum, page) => sum + page.length, 0);
  if (pages.every((page) => page.trim() === ''))
    return {
      problem:
        'This PDF holds pictures of its pages, not text (a scan), so it cannot be read. Type the list into the template instead.',
    };
  if (chars > SETUP_DOCUMENT_MAX_CHARS)
    return {
      problem:
        'This PDF holds more text than one reading takes. Split it and upload the part that holds the list.',
    };
  return pages;
}

async function load(tx: Db, _tenantId: string, batchId: string): Promise<AiLoaded | 'stale'> {
  const document = await setupDocumentPages(tx, batchId);
  if (!document || !isSetupDocumentStep(document.step)) return 'stale';
  const columns = SETUP_TEMPLATES[document.step].map((column) => ({
    name: column.header,
    holds: column.help,
    required: column.required === true,
    ...(column.choices ? { oneOf: [...column.choices] } : {}),
  }));
  return {
    task: TASK,
    input: { list: STEP_NAMES[document.step], columns, pages: document.pages },
    facts: { step: document.step },
  };
}

/**
 * Words as they are compared: letters, digits and the marks that belong to a letter (a Gujarati vowel sign is a
 * mark), one space between them, padded so a whole word can be looked for. A PDF breaks lines and spaces where the
 * eye sees none, so every run of anything else counts as one gap.
 */
const words = (text: string): string =>
  ` ${text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim()} `;

/** What the redactor leaves where it removed something: `[PERSON_1]`, `[PHONE]`, `[PLANT]`. Never a value. */
const REMOVED = /\[[A-Z]+(?:_\d+)?\]/;

/**
 * Keeps a value only when its column is one of the template's and its text is on the page it names. A value the
 * reader made up, reworded or took from a removed name is on no page, so it is dropped and counted.
 */
export function groundRows(
  answer: SetupReadAnswer,
  step: SetupTemplateStep,
  pages: readonly { page: number; text: string }[],
): { output: SetupReadOutput; dropped: number } {
  const headers = new Map(SETUP_TEMPLATES[step].map((c) => [setupHeaderKey(c.header), c.header]));
  const textOf = new Map(pages.map((page) => [page.page, words(page.text)]));
  let dropped = 0;
  const rows: SetupReadOutput['rows'] = [];
  for (const row of answer.rows) {
    const text = textOf.get(row.page) ?? '';
    const cells: Record<string, string> = {};
    for (const cell of row.cells) {
      const header = headers.get(setupHeaderKey(cell.column));
      // Whole words only: `TC-4` is not on a page that says `TC-42`.
      const value = words(cell.value);
      const onPage = value.trim() !== '' && !REMOVED.test(cell.value) && text.includes(value);
      if (header && onPage && !(header in cells)) cells[header] = cell.value.trim();
      else dropped += 1;
    }
    if (Object.keys(cells).length > 0) rows.push({ page: row.page, cells });
  }
  return { output: { rows, dropped }, dropped };
}

function ground(_tx: Db, _tenantId: string, answer: SetupReadAnswer, loaded: AiLoaded) {
  const input = loaded.input as { pages: { page: number; text: string }[] };
  const { step } = loaded.facts as { step: SetupTemplateStep };
  const grounded = groundRows(answer, step, input.pages);
  const result: AiGrounded = {
    output: grounded.output as unknown as AiJson,
    evidenceTicketIds: [],
    dropped: grounded.dropped,
  };
  return Promise.resolve(result);
}

export const setupReadFeature: AiFeature<SetupReadAnswer> = {
  name: 'setup_read',
  promptVersion: SETUP_READ_VERSION,
  outputSchema: {
    name: 'setup_rows',
    description: 'The rows of one list, copied from the pages of a document.',
    jsonSchema: ANSWER_JSON_SCHEMA,
    zod: answerSchema,
    // The test provider reads nothing: it must never put an invented row in front of a person.
    example: { rows: [] },
  },
  // 60 rows of a dozen short cells fit in 4,096 tokens; 75 s stays inside the job's 90 s claim.
  limits: { maxOutputTokens: 4096, timeoutMs: 75_000 },
  load,
  ground,
};

/** The rows that were read, as a table of the template: from here on a document is checked like a spreadsheet. */
export function tableOfRows(step: SetupTemplateStep, output: SetupReadOutput): Table | FileProblem {
  const headers = SETUP_TEMPLATES[step].map((column) => column.header);
  if (output.rows.length === 0)
    return {
      problem: `No ${STEP_NAMES[step].toLowerCase()} list was found in this document. Check that it is the right file, or type the list into the template.`,
    };
  const grid: Cell[][] = [
    headers,
    ...output.rows.map((row) => headers.map((header) => row.cells[header] ?? null)),
  ];
  const table = readTable(step, grid);
  if ('problem' in table) return table;
  // Row 2 of the grid is the first row that was read.
  for (const row of table.rows) row.page = output.rows[row.row - 2]?.page;
  return table;
}
