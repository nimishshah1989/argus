import type { FastifyBaseLogger, FastifyInstance, FastifyReply } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { canSettingsLists } from '@uptimo/domain';
import { corrections } from '@uptimo/domain/glossary';
import {
  SPEECH_AUDIO_MAX_BYTES,
  SPEECH_AUDIO_TYPES,
  apiError,
  speechApprovedSchema,
  speechConsentSchema,
  speechQuerySchema,
  type SpeechHeard,
  type SpeechLang,
  type SpeechLearned,
  type SpeechStatus,
} from '@uptimo/shared';
import { withTenant, type AuthContext } from '../../../kernel/index.js';
import { requireAuth } from '../../identity/index.js';
import { actorOf, forbidden, glossaryWords, setting } from '../../plant/index.js';
import type { SpeechConfig } from './config.js';
import { SpeechProviderError, type SpeechProvider } from './provider.js';
import {
  approveNote,
  approvedPairs,
  insertBrowserPair,
  insertNote,
  serviceNotesSince,
} from '../repo/speech.js';

type Db = Pick<PoolClient, 'query'>;
const DAY_MS = 24 * 3_600_000;
const KEY_TERMS = 50;

/** What the first bytes say the recording is, whatever the sender claimed. */
export function audioType(bytes: Buffer): string | null {
  const head = bytes.subarray(0, 4);
  if (head.equals(Buffer.from('1a45dfa3', 'hex'))) return 'audio/webm';
  if (head.toString('latin1') === 'OggS') return 'audio/ogg';
  if (bytes.subarray(4, 8).toString('latin1') === 'ftyp') return 'audio/mp4';
  if (head.toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WAVE')
    return 'audio/wav';
  return null;
}

/** The plant's signed yes, or null: without it no voice leaves for a speech service (as for `ai.consent`). */
async function consentOf(tx: Db, tenantId: string): Promise<{ keepAudio: boolean } | null> {
  const consent = speechConsentSchema.safeParse(await setting(tx, tenantId, 'speech.consent'));
  return consent.success && consent.data.status === 'granted' ? consent.data : null;
}

/** Hints for the service: the plant's own glossary words, then the words workers corrected to. */
async function keyTerms(tx: Db, tenantId: string): Promise<string[]> {
  const own = await glossaryWords(tx, tenantId, KEY_TERMS);
  const taught = corrections(await approvedPairs(tx, tenantId)).map((c) => c.approved);
  return [...new Set([...own, ...taught])].slice(0, KEY_TERMS);
}

const unavailable = (reply: FastifyReply, why: string) =>
  reply.code(503).send(apiError('not_configured', why));

export interface SpeechDeps {
  pool: Pool;
  provider: SpeechProvider | null;
  config: SpeechConfig;
  now?: () => Date;
}

function registerStatus(app: FastifyInstance, deps: SpeechDeps): void {
  app.get('/api/v1/speech', async (request, reply) => {
    const ctx = await requireAuth(deps.pool, request, reply);
    if (!ctx) return;
    const consent =
      deps.provider &&
      (await withTenant(deps.pool, ctx.tenantId, (tx) => consentOf(tx, ctx.tenantId)));
    return reply.send({ server: Boolean(consent) } satisfies SpeechStatus);
  });
}

/**
 * `POST /speech/notes?lang=&field=`: the body is the recording itself. Answers what was heard, in the worker's own
 * language, for them to check. 503 when there is no key or no consent, or the service failed: the phone then uses its
 * own recogniser. Nothing is put on a ticket here.
 */
function registerNotes(app: FastifyInstance, deps: SpeechDeps): void {
  app.addContentTypeParser(
    [...SPEECH_AUDIO_TYPES],
    { parseAs: 'buffer', bodyLimit: SPEECH_AUDIO_MAX_BYTES },
    (_request, body, done) => done(null, body),
  );
  app.post(
    '/api/v1/speech/notes',
    { bodyLimit: SPEECH_AUDIO_MAX_BYTES },
    async (request, reply) => {
      const ctx = await requireAuth(deps.pool, request, reply);
      if (!ctx) return;
      const query = speechQuerySchema.safeParse(request.query);
      const bytes = Buffer.isBuffer(request.body) ? request.body : null;
      const mime = bytes && audioType(bytes);
      if (!query.success || !bytes || !mime)
        return reply.code(422).send(apiError('validation', 'Send a voice recording', 'audio'));
      const { lang, field } = query.data;
      return readNote(deps, { ctx, reply, log: request.log }, { bytes, mime, lang, field });
    },
  );
}

interface NoteInput {
  bytes: Buffer;
  mime: string;
  lang: SpeechLang;
  field: string;
}
interface NoteCall {
  ctx: AuthContext;
  reply: FastifyReply;
  log: FastifyBaseLogger;
}

/** What must hold before a recording leaves: a service, the plant's consent, room in today's limit. */
async function gate(deps: SpeechDeps, call: NoteCall) {
  const { ctx, reply } = call;
  const now = (deps.now ?? (() => new Date()))();
  if (!deps.provider) return void unavailable(reply, 'No speech service is set up');
  const before = await withTenant(deps.pool, ctx.tenantId, async (tx) => ({
    consent: await consentOf(tx, ctx.tenantId),
    used: await serviceNotesSince(tx, ctx.tenantId, new Date(now.getTime() - DAY_MS)),
    terms: await keyTerms(tx, ctx.tenantId),
  }));
  if (!before.consent) return void unavailable(reply, 'The plant has not agreed to voice notes');
  if (before.used >= deps.config.dailyNotes)
    return void reply.code(429).send(apiError('rate_limited', 'Voice notes for today are used up'));
  return { provider: deps.provider, consent: before.consent, terms: before.terms };
}

async function readNote(deps: SpeechDeps, call: NoteCall, input: NoteInput) {
  const { ctx, reply } = call;
  const ok = await gate(deps, call);
  if (!ok) return;
  const { bytes, mime, lang, field } = input;
  try {
    const result = await ok.provider.transcribe({ audio: bytes, mime, lang, keyTerms: ok.terms });
    if (result.heard === '')
      return reply.code(422).send(apiError('validation', 'Nothing was heard', 'audio'));
    const noteId = await withTenant(deps.pool, ctx.tenantId, (tx) =>
      insertNote(tx, {
        tenantId: ctx.tenantId,
        loginId: ctx.loginId,
        personId: ctx.personId,
        lang,
        field,
        provider: ok.provider.ref,
        heard: result.heard.slice(0, 2000),
        english: result.english?.slice(0, 2000) ?? null,
        audio: ok.consent.keepAudio ? { bytes, mime } : null,
        audioBytes: bytes.length,
      }),
    );
    const heard: SpeechHeard = { noteId, heard: result.heard, english: result.english };
    return reply.send(heard);
  } catch (error) {
    if (!(error instanceof SpeechProviderError)) throw error;
    call.log.warn({ speech: error.code }, 'speech service failed');
    return unavailable(reply, 'The speech service did not answer');
  }
}

/** `POST /speech/approved`: the text the worker approved, beside what was heard. */
function registerApproved(app: FastifyInstance, deps: SpeechDeps): void {
  app.post('/api/v1/speech/approved', async (request, reply) => {
    const ctx = await requireAuth(deps.pool, request, reply);
    if (!ctx) return;
    const body = speechApprovedSchema.safeParse(request.body);
    if (!body.success)
      return reply
        .code(422)
        .send(apiError('validation', 'Send the heard and the approved text', 'approved'));
    const saved = await withTenant(deps.pool, ctx.tenantId, async (tx) => {
      if (body.data.noteId) return approveNote(tx, ctx, body.data);
      await insertBrowserPair(tx, ctx, body.data);
      return true;
    });
    if (!saved) return reply.code(404).send(apiError('not_found', 'Unknown voice note', 'noteId'));
    return reply.code(204).send();
  });
}

/** `GET /speech/learned`: for whoever keeps the glossary (head, admin). */
function registerLearned(app: FastifyInstance, deps: SpeechDeps): void {
  app.get('/api/v1/speech/learned', async (request, reply) => {
    const ctx = await requireAuth(deps.pool, request, reply);
    if (!ctx) return;
    if (!canSettingsLists(actorOf(ctx))) return forbidden(reply);
    const pairs = await withTenant(deps.pool, ctx.tenantId, (tx) =>
      approvedPairs(tx, ctx.tenantId),
    );
    return reply.send({
      notes: pairs.length,
      unchanged: pairs.filter((p) => p.heard.trim() === p.approved.trim()).length,
      corrections: corrections(pairs).slice(0, 100),
    } satisfies SpeechLearned);
  });
}

export function registerSpeechRoutes(app: FastifyInstance, deps: SpeechDeps): void {
  registerStatus(app, deps);
  registerNotes(app, deps);
  registerApproved(app, deps);
  registerLearned(app, deps);
}
