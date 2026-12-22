import type { FastifyBaseLogger, FastifyInstance, FastifyReply } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { canSettingsLists, canSpeak } from '@uptimo/domain';
import { corrections } from '@uptimo/domain/glossary';
import {
  SPEECH_AUDIO_MAX_BYTES,
  SPEECH_AUDIO_TYPES,
  apiError,
  speechApprovedSchema,
  SPEECH_DEFAULT_LANG,
  SPEECH_PLANT_SETTING,
  speechConsentSchema,
  speechEnglishBodySchema,
  speechLanguagePutSchema,
  speechLanguageSchema,
  speechPersonSetting,
  speechQuerySchema,
  type SpeechEnglish,
  type SpeechHeard,
  type SpeechLang,
  type SpeechLearned,
  type SpeechStatus,
} from '@uptimo/shared';
import { contract, withTenant, type AuthContext } from '../../../kernel/index.js';
import { requireAuth } from '../../identity/index.js';
import {
  actorOf,
  deleteSetting,
  forbidden,
  glossaryWords,
  setting,
  upsertSetting,
} from '../../plant/index.js';
import type { SpeechConfig } from './config.js';
import { BUILT_IN_HINTS } from './hints.js';
import { SpeechProviderError, type SpeechErrorCode, type SpeechProvider } from './provider.js';
import {
  approveNote,
  approvedPairs,
  completeNote,
  failNote,
  insertBrowserPair,
  pairCounts,
  reserveNote,
} from '../repo/speech.js';

type Db = Pick<PoolClient, 'query'>;
const DAY_MS = 24 * 3_600_000;
const KEY_TERMS = 50;
/** Of the hints, this many places are kept for the words workers corrected to, however long the glossary is. */
const TAUGHT_TERMS = 20;
/** The longest text kept and answered; the approval that follows must repeat it exactly. */
const TEXT_MAX = 2000;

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

/**
 * Hints for the service: the words workers corrected to (most frequent first, up to their share), then the plant's
 * own glossary words, then more corrections, then the built-in part words for whatever room is left.
 */
async function keyTerms(tx: Db, tenantId: string): Promise<string[]> {
  const own = await glossaryWords(tx, tenantId, KEY_TERMS);
  const taught = corrections(await approvedPairs(tx, tenantId)).map((c) => c.approved);
  return [
    ...new Set([...taught.slice(0, TAUGHT_TERMS), ...own, ...taught, ...BUILT_IN_HINTS]),
  ].slice(0, KEY_TERMS);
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
    if (!canSpeak(actorOf(ctx))) return forbidden(reply);
    return withTenant(deps.pool, ctx.tenantId, async (tx) => {
      const consent = deps.provider ? await consentOf(tx, ctx.tenantId) : null;
      const plant = speechLanguageSchema.safeParse(
        await setting(tx, ctx.tenantId, SPEECH_PLANT_SETTING),
      );
      const own = ctx.personId
        ? speechLanguageSchema.safeParse(
            await setting(tx, ctx.tenantId, speechPersonSetting(ctx.personId)),
          )
        : null;
      const plantLang = plant.success ? plant.data : SPEECH_DEFAULT_LANG;
      const personChoice = own?.success ? own.data : null;
      return reply.send({
        server: Boolean(consent),
        lang: personChoice ?? plantLang,
        plantLang,
        personLang: personChoice,
      } satisfies SpeechStatus);
    });
  });
  // The person's own language wins over the plant's; null hands the choice back to the plant.
  app.put(
    '/api/v1/speech/language',
    contract({ body: speechLanguagePutSchema }),
    async (request, reply) => {
      const ctx = await requireAuth(deps.pool, request, reply);
      if (!ctx) return;
      if (!canSpeak(actorOf(ctx)) || !ctx.personId) return forbidden(reply);
      const body = speechLanguagePutSchema.safeParse(request.body);
      if (!body.success)
        return reply.code(422).send(apiError('validation', 'Invalid language', 'lang'));
      const personId = ctx.personId;
      const { lang } = body.data;
      const key = speechPersonSetting(personId);
      await withTenant(deps.pool, ctx.tenantId, (tx) =>
        lang === null
          ? deleteSetting(tx, ctx.tenantId, key)
          : upsertSetting(tx, ctx.tenantId, key, lang),
      );
      return reply.send({ ok: true });
    },
  );
}

/**
 * `POST /speech/notes?lang=&field=`: the body is the recording itself. Answers what was heard, in the worker's own
 * language, for them to check. 503 when there is no key or no consent, or the service failed; 429 when today's limit
 * is used up. Either way the phone then uses its own recogniser. Nothing is put on a ticket here.
 */
function registerNotes(app: FastifyInstance, deps: SpeechDeps): void {
  app.addContentTypeParser(
    [...SPEECH_AUDIO_TYPES],
    { parseAs: 'buffer', bodyLimit: SPEECH_AUDIO_MAX_BYTES },
    (_request, body, done) => done(null, body),
  );
  app.post(
    '/api/v1/speech/notes',
    {
      bodyLimit: SPEECH_AUDIO_MAX_BYTES,
      ...contract({ upload: SPEECH_AUDIO_TYPES, query: speechQuerySchema }),
    },
    async (request, reply) => {
      const ctx = await requireAuth(deps.pool, request, reply);
      if (!ctx) return;
      if (!canSpeak(actorOf(ctx))) return forbidden(reply);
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

/** What must hold before a recording leaves: a service, the plant's consent, a slot in today's limit (taken here). */
async function gate(deps: SpeechDeps, call: NoteCall) {
  const { ctx, reply } = call;
  const now = (deps.now ?? (() => new Date()))();
  const provider = deps.provider;
  if (!provider) return void unavailable(reply, 'No speech service is set up');
  const before = await withTenant(deps.pool, ctx.tenantId, async (tx) => {
    const consent = await consentOf(tx, ctx.tenantId);
    if (!consent) return 'noConsent' as const;
    const noteId = await reserveNote(tx, {
      tenantId: ctx.tenantId,
      provider: provider.ref,
      since: new Date(now.getTime() - DAY_MS),
      limit: deps.config.dailyNotes,
    });
    if (!noteId) return 'full' as const;
    return { consent, noteId, terms: await keyTerms(tx, ctx.tenantId) };
  });
  if (before === 'noConsent')
    return void unavailable(reply, 'The plant has not agreed to voice notes');
  if (before === 'full')
    return void reply.code(429).send(apiError('rate_limited', 'Voice notes for today are used up'));
  return { provider, ...before };
}

async function readNote(deps: SpeechDeps, call: NoteCall, input: NoteInput) {
  const { ctx, reply } = call;
  const ok = await gate(deps, call);
  if (!ok) return;
  const { bytes, mime, lang, field } = input;
  const failed = (outcome: SpeechErrorCode | null) =>
    withTenant(deps.pool, ctx.tenantId, (tx) => failNote(tx, ctx.tenantId, ok.noteId, outcome));
  try {
    const result = await ok.provider.transcribe({ audio: bytes, mime, lang, keyTerms: ok.terms });
    // Without this a broken English leg would turn every note into rule-made English and nobody would know.
    if (result.englishFailed)
      call.log.warn({ speech: result.englishFailed, leg: 'english' }, 'speech service failed');
    const heard = result.heard.slice(0, TEXT_MAX);
    if (heard === '') {
      await failed(null);
      return reply.code(422).send(apiError('validation', 'Nothing was heard', 'audio'));
    }
    const english = result.english?.slice(0, TEXT_MAX) ?? null;
    await withTenant(deps.pool, ctx.tenantId, (tx) =>
      completeNote(tx, {
        tenantId: ctx.tenantId,
        id: ok.noteId,
        loginId: ctx.loginId,
        personId: ctx.personId,
        lang,
        field,
        heard,
        english,
        audio: ok.consent.keepAudio ? { bytes, mime } : null,
        audioBytes: bytes.length,
      }),
    );
    // Answered exactly as stored: the approval is matched against the stored text.
    return reply.send({ noteId: ok.noteId, heard, english } satisfies SpeechHeard);
  } catch (error) {
    if (!(error instanceof SpeechProviderError)) throw error;
    await failed(error.code);
    call.log.warn({ speech: error.code }, 'speech service failed');
    return unavailable(reply, 'The speech service did not answer');
  }
}

/** `POST /speech/approved`: the text the worker approved, beside what was heard. */
function registerApproved(app: FastifyInstance, deps: SpeechDeps): void {
  app.post(
    '/api/v1/speech/approved',
    contract({ body: speechApprovedSchema }),
    async (request, reply) => {
      const ctx = await requireAuth(deps.pool, request, reply);
      if (!ctx) return;
      if (!canSpeak(actorOf(ctx))) return forbidden(reply);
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
      if (!saved)
        return reply.code(404).send(apiError('not_found', 'Unknown voice note', 'noteId'));
      return reply.code(204).send();
    },
  );
}

/** `GET /speech/learned`: for whoever keeps the glossary (head, admin). */
function registerLearned(app: FastifyInstance, deps: SpeechDeps): void {
  app.get('/api/v1/speech/learned', async (request, reply) => {
    const ctx = await requireAuth(deps.pool, request, reply);
    if (!ctx) return;
    if (!canSettingsLists(actorOf(ctx))) return forbidden(reply);
    const learned = await withTenant(deps.pool, ctx.tenantId, async (tx) => ({
      ...(await pairCounts(tx, ctx.tenantId)),
      // The learner reads the newest pairs; the two counts above are of every pair.
      corrections: corrections(await approvedPairs(tx, ctx.tenantId)).slice(0, 100),
    }));
    return reply.send(learned satisfies SpeechLearned);
  });
}

/**
 * `POST /speech/english`: words the worker typed or corrected in Gujarati or Hindi, put into English by the service.
 * Before 22 Dec such words got only the word-list reading, which spells Hindi in English letters. Same gates as a
 * voice note (a service and the plant's consent), but no slot of the day's notes: text costs far less than audio.
 */
function registerEnglish(app: FastifyInstance, deps: SpeechDeps): void {
  app.post(
    '/api/v1/speech/english',
    contract({ body: speechEnglishBodySchema }),
    async (request, reply) => {
      const ctx = await requireAuth(deps.pool, request, reply);
      if (!ctx) return;
      if (!canSpeak(actorOf(ctx))) return forbidden(reply);
      const body = speechEnglishBodySchema.safeParse(request.body);
      if (!body.success)
        return reply
          .code(422)
          .send(apiError('validation', 'Send the words and their language', 'text'));
      const toEnglish = deps.provider?.english;
      if (!toEnglish) return unavailable(reply, 'No speech service is set up');
      const consent = await withTenant(deps.pool, ctx.tenantId, (tx) =>
        consentOf(tx, ctx.tenantId),
      );
      if (!consent) return unavailable(reply, 'The plant has not agreed to voice notes');
      try {
        const english = await toEnglish.call(deps.provider, body.data.text, body.data.lang);
        return reply.send({ english: english.slice(0, TEXT_MAX) } satisfies SpeechEnglish);
      } catch (error) {
        if (!(error instanceof SpeechProviderError)) throw error;
        request.log.warn({ speech: error.code, leg: 'text' }, 'speech service failed');
        return unavailable(reply, 'The speech service did not answer');
      }
    },
  );
}

export function registerSpeechRoutes(app: FastifyInstance, deps: SpeechDeps): void {
  registerStatus(app, deps);
  registerNotes(app, deps);
  registerEnglish(app, deps);
  registerApproved(app, deps);
  registerLearned(app, deps);
}
