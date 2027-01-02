import { z } from 'zod';

/**
 * The reader service (services/reader, ADR 0166): reads scanned pages and turns text into meaning vectors on our own
 * server. It holds no data. Without READER_URL there is no reader: scans are refused as before and search is words only.
 */

export interface ReaderConfig {
  url: string | null;
  token: string | null;
  /** One embedding call; a question waits on this, so it is short. */
  embedTimeoutMs: number;
  /** One batch of pages; about 10 s a scanned page on one core. */
  readTimeoutMs: number;
}

type Env = Record<string, string | undefined>;
const present = (v: string | undefined): string | null =>
  v !== undefined && v.trim() !== '' ? v.trim() : null;

export function readerConfigFromEnv(env: Env): ReaderConfig {
  const url = present(env.READER_URL);
  if (url !== null && !/^https?:\/\/[^\s/]+(:\d+)?\/?$/.test(url))
    throw new Error('Reader config: READER_URL must be a base address such as http://reader:8090');
  return {
    url: url?.replace(/\/$/, '') ?? null,
    token: present(env.READER_TOKEN),
    embedTimeoutMs: 8_000,
    readTimeoutMs: 290_000,
  };
}

export const EMBED_DIM = 1024;
/**
 * Pages read in one call to the reader, and so in one job. Node's fetch gives up on a reply that takes over 300 s
 * to start; with the reader held to one CPU a scanned page takes about 15 s, so 20 pages ran past it and the read
 * stopped for good. Six pages take about 90 s, with room for hard pages.
 */
export const READ_BATCH = 6;

const pageReadingSchema = z.object({
  page: z.number().int().min(1),
  kind: z.enum(['text', 'scan', 'drawing', 'blank']),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  confidence: z.number().min(0).max(1).nullable(),
  markdown: z.string().max(200_000),
  second: z.string().max(200_000).nullable(),
  image: z.string().max(1_100_000).nullable(),
  image_type: z.enum(['image/webp', 'image/jpeg', 'image/png']).nullable(),
});
export type PageReading = z.infer<typeof pageReadingSchema>;

const readReplySchema = z.object({
  pages: z.number().int().min(0),
  readings: z.array(pageReadingSchema).max(40),
});
const embedReplySchema = z.object({
  model: z.string().min(1).max(80),
  dim: z.literal(EMBED_DIM),
  vectors: z.array(z.array(z.number()).length(EMBED_DIM)),
});

export class ReaderError extends Error {
  constructor(
    readonly code: 'off' | 'busy' | 'unreadable' | 'slow' | 'failed',
    message: string,
  ) {
    super(message);
  }
}

export interface Reader {
  /** Pages first..last of a PDF, and how many pages it has. */
  read(
    pdf: Buffer,
    first: number,
    last: number,
  ): Promise<{ pages: number; readings: PageReading[] }>;
  /** One normalised vector per text, and the model's name. */
  embed(texts: string[]): Promise<{ model: string; vectors: number[][] }>;
}

export function createReader(config: ReaderConfig, fetchImpl: typeof fetch = fetch): Reader | null {
  const { url, token } = config;
  if (url === null) return null;
  const headers = (extra: Record<string, string>): Record<string, string> =>
    token === null ? extra : { ...extra, 'x-reader-token': token };

  async function call(path: string, init: RequestInit, timeoutMs: number): Promise<unknown> {
    let response: Response;
    try {
      response = await fetchImpl(`${url}${path}`, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      // Our own wait running out proves nothing about the pages (a dropped connection looks the same): only the
      // reader's own 504 below says the pages took too long.
      throw new ReaderError('failed', `reader unreachable: ${(error as Error).name}`);
    }
    if (response.status === 429) throw new ReaderError('busy', 'reader busy');
    if (response.status === 504) throw new ReaderError('slow', 'reader took too long');
    if (response.status === 422 || response.status === 400)
      throw new ReaderError('unreadable', `reader refused the file (${response.status})`);
    if (!response.ok) throw new ReaderError('failed', `reader answered ${response.status}`);
    return response.json();
  }

  return {
    async read(pdf, first, last) {
      const body = await call(
        `/read?first=${first}&last=${last}`,
        {
          method: 'POST',
          headers: headers({ 'content-type': 'application/pdf' }),
          body: new Uint8Array(pdf),
        },
        config.readTimeoutMs,
      );
      const parsed = readReplySchema.safeParse(body);
      if (!parsed.success) throw new ReaderError('failed', 'reader reply out of shape');
      return parsed.data;
    },
    async embed(texts) {
      if (texts.length === 0) return { model: '', vectors: [] };
      const waitMs = config.embedTimeoutMs + texts.length * EMBED_MS_PER_TEXT;
      // The reader stops 2 s before we give up (504), so an abandoned call never holds its CPU.
      const budgetS = Math.max(1, (waitMs - 2_000) / 1_000);
      const body = await call(
        '/embed',
        {
          method: 'POST',
          headers: headers({ 'content-type': 'application/json' }),
          body: JSON.stringify({ texts, budgetS }),
        },
        waitMs,
      );
      const parsed = embedReplySchema.safeParse(body);
      if (!parsed.success || parsed.data.vectors.length !== texts.length)
        throw new ReaderError('failed', 'reader reply out of shape');
      return { model: parsed.data.model, vectors: parsed.data.vectors };
    },
  };
}

/** Wait per text on /embed: a 512-token passage takes one reader CPU about 3 s, so this leaves room for a slow try. */
const EMBED_MS_PER_TEXT = 10_000;

/** A vector as pgvector's text form: "[0.1,0.2,...]". */
export const vectorLiteral = (v: readonly number[]): string => `[${v.join(',')}]`;

let fromEnv: Reader | null | undefined;
/** The reader this server was started with (READER_URL), made once. */
export function envReader(): Reader | null {
  if (fromEnv === undefined) fromEnv = createReader(readerConfigFromEnv(process.env));
  return fromEnv;
}
